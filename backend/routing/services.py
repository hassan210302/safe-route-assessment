import math
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace

from routing.geometry import shared_fraction
from routing.tomtom import Coordinate, NoRouteError, Route, Truck, calculate_routes

ROUTE_COUNT = 3
MAX_SHARED_FRACTION = 0.7
# Detour points sit this far to each side of the straight line, as a share of its length.
DETOUR_OFFSET = 0.15
# A detour slower than this is a dead end or a loop, not a real alternative.
MAX_DETOUR_SLOWDOWN = 1.4


@dataclass(frozen=True)
class RouteOptions:
    routes: list[Route]
    weight_limits_ignored: bool


def find_route_options(origin: Coordinate, destination: Coordinate, truck: Truck) -> RouteOptions:
    """Returns up to three truck routes, fastest first.

    If no road can carry the truck's weight, routes that ignore weight limits are
    returned instead, so the driver still has options to review.
    """
    try:
        return RouteOptions(_find_route_options(origin, destination, truck), False)
    except NoRouteError:
        unlimited = replace(truck, gross_weight_lb=None)
        return RouteOptions(_find_route_options(origin, destination, unlimited), True)


def _find_route_options(origin: Coordinate, destination: Coordinate, truck: Truck) -> list[Route]:
    """Combines TomTom's alternatives, its shortest route and, if needed, detours.

    The alternatives sometimes miss a good route that the "shortest" mode finds, so
    both are requested. If they still overlap too much, routes forced through a
    point on either side of the direct line fill the gap.
    """
    with ThreadPoolExecutor(max_workers=2) as executor:
        fastest = executor.submit(
            calculate_routes, origin, destination, truck, alternatives=ROUTE_COUNT - 1
        )
        shortest = executor.submit(
            calculate_routes, origin, destination, truck, route_type="shortest"
        )
        candidates = [*fastest.result(), *shortest.result()]

        if len(distinct_routes(candidates)) < ROUTE_COUNT:
            detours = executor.map(
                lambda via: _route_via(origin, destination, truck, via),
                detour_points(origin, destination),
            )
            slowest_allowed = MAX_DETOUR_SLOWDOWN * min(r.duration_minutes for r in candidates)
            candidates += [
                route
                for routes in detours
                for route in routes
                if route.duration_minutes <= slowest_allowed
            ]

    return select_routes(candidates)


def _route_via(
    origin: Coordinate, destination: Coordinate, truck: Truck, via: Coordinate
) -> list[Route]:
    try:
        return calculate_routes(origin, destination, truck, via=via)
    except NoRouteError:
        return []


def detour_points(origin: Coordinate, destination: Coordinate) -> list[Coordinate]:
    """One point on each side of the midpoint of the straight line between the two places."""
    mid_lat = (origin.lat + destination.lat) / 2
    mid_lon = (origin.lon + destination.lon) / 2
    # A degree of longitude is shorter than a degree of latitude away from the equator.
    lon_scale = math.cos(math.radians(mid_lat))
    d_lat = destination.lat - origin.lat
    d_lon = (destination.lon - origin.lon) * lon_scale
    return [
        Coordinate(mid_lat + side * d_lon, mid_lon - side * d_lat / lon_scale)
        for side in (DETOUR_OFFSET, -DETOUR_OFFSET)
    ]


def distinct_routes(candidates: Sequence[Route]) -> list[Route]:
    """Fastest first, skipping any route that mostly follows a faster one."""
    distinct: list[Route] = []
    for route in sorted(candidates, key=lambda route: route.duration_minutes):
        if all(shared_fraction(route.path, kept.path) < MAX_SHARED_FRACTION for kept in distinct):
            distinct.append(route)
    return distinct


def select_routes(candidates: Sequence[Route]) -> list[Route]:
    """Prefers routes on different roads, then fills any gap with the fastest of the rest."""
    distinct = distinct_routes(candidates)
    similar = sorted(
        (route for route in candidates if route not in distinct),
        key=lambda route: route.duration_minutes,
    )
    selected = (distinct + similar)[:ROUTE_COUNT]
    return sorted(selected, key=lambda route: route.duration_minutes)
