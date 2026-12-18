"""Turns TomTom's route geometry and timing into evenly spaced milestones."""

from dataclasses import dataclass
from typing import Any

import numpy as np

METERS_PER_MILE = 1609.344
EARTH_RADIUS_METERS = 6_371_000
# 10, 25 and 50 mile checkpoints are all multiples of this, so one list serves every interval.
MILESTONE_SPACING_MILES = 5


@dataclass(frozen=True)
class Milestone:
    lon: float
    lat: float
    miles: float
    minutes: float


def build_milestones(
    points: list[tuple[float, float]], progress: list[dict[str, Any]]
) -> list[Milestone]:
    """Places a milestone every five miles, plus one at the destination.

    `points` are (lon, lat) pairs. `progress` is TomTom's sparse list of distance and
    travel time from the start; times between entries are interpolated by distance.
    """
    lons, lats = np.array(points).T
    progress_index = np.array([0] + [entry["pointIndex"] for entry in progress])
    progress_meters = np.array([0] + [entry["distanceInMeters"] for entry in progress])
    progress_seconds = np.array([0] + [entry["travelTimeInSeconds"] for entry in progress])

    # Straight-line sums drift slightly from TomTom's road distances, so pin them to its figures.
    measured = _cumulative_meters(lons, lats)
    point_meters = np.interp(measured, measured[progress_index], progress_meters)

    total_meters = progress_meters[-1]
    targets = np.arange(0, total_meters, MILESTONE_SPACING_MILES * METERS_PER_MILE)
    targets = np.append(targets, total_meters)

    return [
        Milestone(lon=float(lon), lat=float(lat), miles=float(miles), minutes=float(minutes))
        for lon, lat, miles, minutes in zip(
            np.interp(targets, point_meters, lons),
            np.interp(targets, point_meters, lats),
            targets / METERS_PER_MILE,
            np.interp(targets, progress_meters, progress_seconds) / 60,
            strict=True,
        )
    ]


def _cumulative_meters(lons: np.ndarray, lats: np.ndarray) -> np.ndarray:
    lon_rad, lat_rad = np.radians(lons), np.radians(lats)
    half_chord = (
        np.sin(np.diff(lat_rad) / 2) ** 2
        + np.cos(lat_rad[:-1]) * np.cos(lat_rad[1:]) * np.sin(np.diff(lon_rad) / 2) ** 2
    )
    steps = 2 * EARTH_RADIUS_METERS * np.arcsin(np.sqrt(half_chord))
    return np.concatenate(([0], np.cumsum(steps)))
