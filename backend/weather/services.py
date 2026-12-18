"""Finds the weather a truck meets at each checkpoint, at the time it gets there."""

from collections.abc import Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import UTC, datetime

from django.core.cache import cache

from weather.batching import hour_runs, pack_runs
from weather.grid import HOUR, Cell, bracketing_hours
from weather.open_meteo import (
    Forecast,
    HourlyWeather,
    RateLimitedError,
    WeatherError,
    fetch_batch,
)
from weather.quota import LocationBudget

# Forecast models refresh about once an hour.
CACHE_SECONDS = 30 * 60
MAX_PARALLEL_REQUESTS = 12
# Open-Meteo allows 600 locations a minute. The margin covers clock differences.
_budget = LocationBudget(limit=550, window_seconds=60)
RATE_LIMITED_WAIT_SECONDS = 60


@dataclass(frozen=True)
class Checkpoint:
    lat: float
    lon: float
    time: datetime


@dataclass(frozen=True)
class Reading:
    wind_mph: float
    gust_mph: float
    rain_in_per_hr: float
    snow_in_per_hr: float


@dataclass(frozen=True)
class Update:
    """Results for some checkpoints, by their position in the request.

    A reading of None means the forecast does not reach that time. `error` is set when
    the checkpoints could not be loaded at all. `retry_after` is set when they have to
    wait for the forecast service's limit, and says how many seconds to wait.
    """

    readings: dict[int, Reading | None]
    error: str = ""
    retry_after: float | None = None


def stream_weather(checkpoints: Sequence[Checkpoint]) -> Iterator[Update]:
    """Yields readings as they become available: cached ones first, then batch by batch.

    When the checkpoints need more locations than the forecast service allows right now,
    the earliest checkpoints in the list are loaded and the rest are reported as deferred.
    """
    needs = [_needed_hours(checkpoint) for checkpoint in checkpoints]
    all_keys = {key for keys in needs for key in keys}
    cached = cache.get_many([_cache_key(*key) for key in all_keys])
    forecast: Forecast = {_parse_cache_key(key): value for key, value in cached.items()}

    pending = set(range(len(checkpoints)))
    if ready := _resolve(pending, needs, checkpoints, forecast):
        yield Update(ready)

    if not pending:
        return

    priority: dict[Cell, int] = {}
    for index in sorted(pending):
        priority.setdefault(needs[index][0][0], index)
    runs = sorted(hour_runs(all_keys - forecast.keys()), key=lambda run: priority[run[0]])
    batches = pack_runs(runs[: _budget.take(len(runs))])
    rate_limited = False

    with ThreadPoolExecutor(max_workers=MAX_PARALLEL_REQUESTS) as executor:
        futures = {executor.submit(fetch_batch, batch): batch for batch in batches}
        for future in as_completed(futures):
            try:
                fetched = future.result()
            except RateLimitedError:
                rate_limited = True
                continue
            except WeatherError as error:
                batch = futures[future]
                failed = {i for i in pending if any(key[0] in batch.cells for key in needs[i])}
                pending.difference_update(failed)
                yield Update(dict.fromkeys(failed), error=str(error))
                continue

            cache.set_many(
                {_cache_key(*key): value for key, value in fetched.items()}, CACHE_SECONDS
            )
            forecast.update(fetched)
            if ready := _resolve(pending, needs, checkpoints, forecast):
                yield Update(ready)

    if pending:
        wait = RATE_LIMITED_WAIT_SECONDS if rate_limited else _budget.seconds_until_free()
        yield Update(dict.fromkeys(pending), retry_after=max(wait, 1))


def _needed_hours(checkpoint: Checkpoint) -> tuple[tuple[Cell, datetime], ...]:
    cell = Cell.containing(checkpoint.lat, checkpoint.lon)
    before, after = bracketing_hours(checkpoint.time.astimezone(UTC))
    return ((cell, before), (cell, after))


def _resolve(
    pending: set[int],
    needs: Sequence[tuple[tuple[Cell, datetime], ...]],
    checkpoints: Sequence[Checkpoint],
    forecast: Forecast,
) -> dict[int, Reading | None]:
    """Removes from `pending` every checkpoint whose hours have arrived and returns them."""
    ready = {}
    for index in [i for i in pending if all(key in forecast for key in needs[i])]:
        before, after = (forecast[key] for key in needs[index])
        ready[index] = (
            None
            if before is None or after is None
            else reading_at(checkpoints[index].time, before, after)
        )
    pending.difference_update(ready)
    return ready


def reading_at(time: datetime, before: HourlyWeather, after: HourlyWeather) -> Reading:
    """The weather at `time`, given the forecasts for the hours on each side of it.

    Wind speed is a snapshot on the hour, so it is interpolated. Gusts, rain and snow
    describe the whole hour ending at `after`, which is the hour the truck is in.
    """
    into_hour = (time.minute * 60 + time.second) / HOUR.total_seconds()
    return Reading(
        wind_mph=before.wind_mph + (after.wind_mph - before.wind_mph) * into_hour,
        gust_mph=after.gust_mph,
        rain_in_per_hr=after.rain_in,
        snow_in_per_hr=after.snow_in,
    )


def _cache_key(cell: Cell, hour: datetime) -> str:
    return f"weather:{cell.lat_step}:{cell.lon_step}:{int(hour.timestamp())}"


def _parse_cache_key(key: str) -> tuple[Cell, datetime]:
    _, lat_step, lon_step, timestamp = key.split(":")
    return Cell(int(lat_step), int(lon_step)), datetime.fromtimestamp(int(timestamp), UTC)
