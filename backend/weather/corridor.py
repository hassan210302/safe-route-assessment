"""Risk levels over the land around a trip's routes, hour by hour, for the heatmap."""

from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha1

import numpy as np
import shapely
from django.core.cache import cache
from shapely.geometry import MultiLineString

from risk.classification import Weather, assess_risk
from weather import quota
from weather.batching import Batch
from weather.grid import CELL_SIZE_DEG, HOUR, Cell
from weather.open_meteo import HourlyWeather, RateLimitedError, fetch_batch

FORECAST_HOURS = 48
# Each cell costs one forecast location, so this bounds the heatmap's share of the budget.
MAX_CELLS = 150
# Locations left free for checkpoint weather, which the recommendation depends on.
CHECKPOINT_RESERVE = 200
CELLS_PER_REQUEST = 50
CACHE_SECONDS = 30 * 60
RATE_LIMITED_WAIT_SECONDS = 60
# Grid spacings in forecast cells (0.05 degrees), finest first. The finest that fits is used.
STEPS_IN_CELLS = (4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40)
# How far to each side of a route the corridor reaches, in degrees (about 25 miles).
MIN_REACH_DEG = 0.35
UNKNOWN = "-"


@dataclass(frozen=True)
class Grid:
    """A regular grid of cell centres. Row 0 is the southern edge, column 0 the western."""

    south: float
    west: float
    step: float
    rows: int
    cols: int
    # (row, column) of every cell that lies inside the corridor.
    cells: tuple[tuple[int, int], ...]

    def center(self, row: int, col: int) -> tuple[float, float]:
        return self.south + row * self.step, self.west + col * self.step


@dataclass(frozen=True)
class Corridor:
    grid: Grid
    start: datetime
    # For each grid cell, one character per hour: the risk level 0-4, or "-" if unknown.
    levels: tuple[str, ...]


class CorridorDeferredError(Exception):
    """The forecast budget is needed elsewhere right now. Ask again after `retry_after`."""

    def __init__(self, retry_after: float) -> None:
        super().__init__("The corridor forecast has to wait for the forecast limit.")
        self.retry_after = retry_after


def build_grid(routes: Sequence[Sequence[tuple[float, float]]]) -> Grid:
    """Lays the finest grid over the routes that stays within MAX_CELLS.

    `routes` are lists of (lon, lat). Cell centres sit on multiples of the grid step, so
    the same trip always produces the same grid and its forecast can be cached.
    """
    lines = MultiLineString([list(route) for route in routes])
    grid = None
    for step_in_cells in STEPS_IN_CELLS:
        step = step_in_cells * CELL_SIZE_DEG
        reach = max(MIN_REACH_DEG, step * 0.75)
        west, south, east, north = lines.buffer(reach).bounds
        first_col, last_col = int(np.floor(west / step)), int(np.ceil(east / step))
        first_row, last_row = int(np.floor(south / step)), int(np.ceil(north / step))
        cols, rows = last_col - first_col + 1, last_row - first_row + 1

        lons, lats = np.meshgrid(
            (first_col + np.arange(cols)) * step, (first_row + np.arange(rows)) * step
        )
        inside = shapely.distance(lines, shapely.points(lons, lats)) <= reach
        grid = Grid(
            south=round(first_row * step, 2),
            west=round(first_col * step, 2),
            step=round(step, 2),
            rows=rows,
            cols=cols,
            cells=tuple((int(row), int(col)) for row, col in np.argwhere(inside)),
        )
        if len(grid.cells) <= MAX_CELLS:
            break
    return grid


def corridor_risk(
    routes: Sequence[Sequence[tuple[float, float]]], departure: datetime, load_weight_lb: float
) -> Corridor:
    """Risk levels for the 48 hours from the departure hour, over the corridor's grid.

    Raises CorridorDeferredError when the forecast budget cannot cover the whole grid
    while keeping the reserve for checkpoints. A partly filled grid is never returned.
    """
    grid = build_grid(routes)
    start = departure.replace(minute=0, second=0, microsecond=0)
    forecasts = _forecasts(grid, start)
    return Corridor(
        grid=grid,
        start=start,
        levels=tuple(_levels(hours, load_weight_lb) for hours in forecasts),
    )


def _forecasts(grid: Grid, start: datetime) -> list[list[HourlyWeather | None]]:
    """The hourly forecast for every grid cell, from the cache or in one parallel fetch."""
    key = _cache_key(grid, start)
    if (cached := cache.get(key)) is not None:
        return cached
    if not quota.forecast_budget.take_all(len(grid.cells), keep_free=CHECKPOINT_RESERVE):
        raise CorridorDeferredError(max(quota.forecast_budget.seconds_until_free(), 1))

    cells = [Cell.containing(*grid.center(row, col)) for row, col in grid.cells]
    end = start + timedelta(hours=FORECAST_HOURS)
    batches = [
        Batch(tuple(cells[index : index + CELLS_PER_REQUEST]), start, end)
        for index in range(0, len(cells), CELLS_PER_REQUEST)
    ]
    try:
        with ThreadPoolExecutor(max_workers=len(batches)) as executor:
            fetched = {}
            for forecast in executor.map(fetch_batch, batches):
                fetched.update(forecast)
    except RateLimitedError as error:
        raise CorridorDeferredError(RATE_LIMITED_WAIT_SECONDS) from error

    forecasts = [
        [fetched.get((cell, start + offset * HOUR)) for offset in range(FORECAST_HOURS + 1)]
        for cell in cells
    ]
    cache.set(key, forecasts, CACHE_SECONDS)
    return forecasts


def _levels(hours: Sequence[HourlyWeather | None], load_weight_lb: float) -> str:
    return "".join(
        UNKNOWN
        if hour is None
        else str(
            int(
                assess_risk(
                    Weather(hour.wind_mph, hour.rain_in, hour.snow_in), load_weight_lb
                ).overall
            )
        )
        for hour in hours
    )


def _cache_key(grid: Grid, start: datetime) -> str:
    shape = f"{grid.south}:{grid.west}:{grid.step}:{grid.cells}"
    return f"corridor:{sha1(shape.encode()).hexdigest()}:{int(start.timestamp())}"
