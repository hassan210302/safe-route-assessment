"""Client for the Open-Meteo forecast API."""

import time
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx

from weather.batching import Batch
from weather.grid import Cell

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY_VARIABLES = "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"
HOUR_FORMAT = "%Y-%m-%dT%H:%M"
# Open-Meteo sometimes rejects one of a burst of parallel requests, then accepts it moments later.
RATE_LIMIT_RETRY_DELAYS = (0.4, 1.2)

# One shared client reuses connections across the parallel batch requests.
_client = httpx.Client(
    timeout=httpx.Timeout(15, connect=5),
    limits=httpx.Limits(max_connections=16, max_keepalive_connections=16),
)


class WeatherError(Exception):
    """The forecast could not be fetched. The message is safe to show to users."""


class RateLimitedError(WeatherError):
    """Open-Meteo refused the request because too many locations were asked for."""


@dataclass(frozen=True)
class HourlyWeather:
    """Wind is the speed on the hour. Gusts, rain and snow cover the hour before it."""

    wind_mph: float
    gust_mph: float
    rain_in: float
    snow_in: float


Forecast = dict[tuple[Cell, datetime], HourlyWeather | None]


def _request(params: dict[str, str]) -> dict | list:
    for delay in (*RATE_LIMIT_RETRY_DELAYS, None):
        try:
            response = _client.get(FORECAST_URL, params=params)
        except httpx.HTTPError as error:
            raise WeatherError("The weather service is not responding.") from error

        if response.is_success:
            return response.json()
        if response.status_code != 429:
            raise WeatherError(f"The weather service returned an error ({response.status_code}).")
        if delay is not None:
            time.sleep(delay)
    raise RateLimitedError("The weather service limit was reached. Try again in a minute.")


def fetch_batch(batch: Batch) -> Forecast:
    """Returns the weather for every cell and hour in the batch. None means no forecast."""
    data = _request(
        {
            "latitude": ",".join(str(cell.lat) for cell in batch.cells),
            "longitude": ",".join(str(cell.lon) for cell in batch.cells),
            "hourly": HOURLY_VARIABLES,
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timezone": "GMT",
            "start_hour": batch.start.strftime(HOUR_FORMAT),
            "end_hour": batch.end.strftime(HOUR_FORMAT),
        }
    )
    # A single location comes back as one object instead of a list.
    locations = data if isinstance(data, list) else [data]

    forecast: Forecast = {}
    for cell, location in zip(batch.cells, locations, strict=True):
        hourly = location["hourly"]
        rows = zip(
            hourly["time"],
            hourly["wind_speed_10m"],
            hourly["wind_gusts_10m"],
            hourly["rain"],
            hourly["showers"],
            hourly["snowfall"],
            strict=True,
        )
        for stamp, wind, gust, rain, showers, snow in rows:
            hour = datetime.strptime(stamp, HOUR_FORMAT).replace(tzinfo=UTC)
            values = (wind, gust, rain, showers, snow)
            forecast[cell, hour] = (
                None
                if None in values
                # Open-Meteo reports steady rain and showers separately.
                else HourlyWeather(wind, gust, rain + showers, snow)
            )
    return forecast
