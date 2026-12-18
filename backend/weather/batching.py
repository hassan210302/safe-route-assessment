"""Groups the forecast hours still needed into small requests that can run in parallel."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta

from weather.grid import HOUR, Cell

MAX_CELLS_PER_BATCH = 40
MAX_BATCH_SPAN = timedelta(hours=6)

# A cell with the first and last consecutive hour it is needed for.
Run = tuple[Cell, datetime, datetime]


@dataclass(frozen=True)
class Batch:
    """One forecast request: every cell is fetched for every hour from start to end."""

    cells: tuple[Cell, ...]
    start: datetime
    end: datetime


def plan_batches(needed: Iterable[tuple[Cell, datetime]]) -> list[Batch]:
    """Packs (cell, hour) needs into batches with few cells and a short time window.

    A request returns every hour in its window for every cell, so its size is cells
    times hours. A truck reaches neighbouring checkpoints at similar times, which means
    sorting by time yields batches that are compact in both directions.
    """
    return pack_runs(hour_runs(needed))


def pack_runs(runs: Iterable[Run]) -> list[Batch]:
    batches: list[Batch] = []
    cells: list[Cell] = []
    start = end = None

    for cell, first_hour, last_hour in sorted(runs, key=lambda run: run[1:]):
        fits = (
            cells
            and len(cells) < MAX_CELLS_PER_BATCH
            and max(end, last_hour) - start <= MAX_BATCH_SPAN
        )
        if not fits:
            if cells:
                batches.append(Batch(tuple(cells), start, end))
            cells, start, end = [], first_hour, last_hour
        cells.append(cell)
        end = max(end, last_hour)

    if cells:
        batches.append(Batch(tuple(cells), start, end))
    return batches


def hour_runs(needed: Iterable[tuple[Cell, datetime]]) -> list[Run]:
    """Merges each cell's hours into runs of consecutive hours. Each run costs one location.

    A cell that two routes reach many hours apart becomes two short runs, not one long one.
    """
    hours_by_cell: dict[Cell, set[datetime]] = {}
    for cell, hour in needed:
        hours_by_cell.setdefault(cell, set()).add(hour)

    runs = []
    for cell, hours in hours_by_cell.items():
        ordered = sorted(hours)
        run_start = previous = ordered[0]
        for hour in ordered[1:]:
            if hour - previous > HOUR:
                runs.append((cell, run_start, previous))
                run_start = hour
            previous = hour
        runs.append((cell, run_start, previous))
    return runs
