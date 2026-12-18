"""Snaps places and times onto the forecast grid so nearby checkpoints share data."""

from dataclasses import dataclass
from datetime import datetime, timedelta

# About 3.5 miles, close to the 2 mile grid of the best US forecast model.
CELL_SIZE_DEG = 0.05
HOUR = timedelta(hours=1)


@dataclass(frozen=True, order=True)
class Cell:
    """A forecast grid square, identified by its centre in whole grid steps."""

    lat_step: int
    lon_step: int

    @classmethod
    def containing(cls, lat: float, lon: float) -> "Cell":
        return cls(round(lat / CELL_SIZE_DEG), round(lon / CELL_SIZE_DEG))

    @property
    def lat(self) -> float:
        return round(self.lat_step * CELL_SIZE_DEG, 2)

    @property
    def lon(self) -> float:
        return round(self.lon_step * CELL_SIZE_DEG, 2)


def bracketing_hours(time: datetime) -> tuple[datetime, datetime]:
    """The forecast hours on each side of `time`. Both are the same on an exact hour."""
    start = time.replace(minute=0, second=0, microsecond=0)
    return start, start if start == time else start + HOUR
