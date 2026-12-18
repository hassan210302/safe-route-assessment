"""Keeps forecast requests inside Open-Meteo's free limit."""

import threading
import time
from collections import deque
from collections.abc import Callable


class LocationBudget:
    """Counts the locations requested in a sliding time window.

    Open-Meteo counts every location in a request as one call and allows 600 a minute
    per server, so the budget is shared by everyone using the app.
    """

    def __init__(
        self, limit: int, window_seconds: float, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._limit = limit
        self._window = window_seconds
        self._clock = clock
        self._spent: deque[tuple[float, int]] = deque()
        self._lock = threading.Lock()

    def take(self, wanted: int) -> int:
        """Reserves up to `wanted` locations and returns how many were granted."""
        with self._lock:
            self._forget_old()
            granted = min(wanted, self._limit - sum(count for _, count in self._spent))
            if granted > 0:
                self._spent.append((self._clock(), granted))
            return max(granted, 0)

    def take_all(self, wanted: int, keep_free: int) -> bool:
        """Reserves all of `wanted`, but only if `keep_free` locations would still be left.

        Lets optional work, such as the heatmap, stand aside for the checkpoint weather
        that the recommendation depends on.
        """
        with self._lock:
            self._forget_old()
            used = sum(count for _, count in self._spent)
            if used + wanted + keep_free > self._limit:
                return False
            self._spent.append((self._clock(), wanted))
            return True

    def seconds_until_free(self) -> float:
        """How long until the oldest reservation leaves the window."""
        with self._lock:
            self._forget_old()
            return self._spent[0][0] + self._window - self._clock() if self._spent else 0

    def _forget_old(self) -> None:
        cutoff = self._clock() - self._window
        while self._spent and self._spent[0][0] <= cutoff:
            self._spent.popleft()


# Open-Meteo allows 600 locations a minute. The margin covers clock differences.
forecast_budget = LocationBudget(limit=550, window_seconds=60)
