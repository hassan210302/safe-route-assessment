from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor

from routing.geometry import shared_fraction
from routing.tomtom import Coordinate, Route, calculate_routes

ROUTE_COUNT = 3
MAX_SHARED_FRACTION = 0.7


def find_route_options(origin: Coordinate, destination: Coordinate) -> list[Route]:
    """Returns up to three truck routes, fastest first.

    TomTom's alternatives sometimes miss a good route that its "shortest" mode finds,
    so both are requested and the best distinct routes are kept.
    """
    with ThreadPoolExecutor(max_workers=2) as executor:
        fastest = executor.submit(
            calculate_routes, origin, destination, alternatives=ROUTE_COUNT - 1
        )
        shortest = executor.submit(calculate_routes, origin, destination, route_type="shortest")
        return select_distinct_routes([*fastest.result(), *shortest.result()])


def select_distinct_routes(candidates: Sequence[Route]) -> list[Route]:
    """Prefers fast routes on different roads, then fills any gap with the fastest of the rest."""
    distinct: list[Route] = []
    similar: list[Route] = []
    for route in sorted(candidates, key=lambda route: route.duration_minutes):
        is_distinct = all(
            shared_fraction(route.path, kept.path) < MAX_SHARED_FRACTION for kept in distinct
        )
        (distinct if is_distinct else similar).append(route)

    selected = (distinct + similar)[:ROUTE_COUNT]
    return sorted(selected, key=lambda route: route.duration_minutes)
