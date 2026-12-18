"""Client for the TomTom Search and Routing APIs.

TomTom's terms do not allow results to be cached on a server, so every call is live.
"""

import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from itertools import pairwise
from typing import Any
from urllib.parse import quote

import httpx
from django.conf import settings
from shapely import LineString

from routing.geometry import simplify
from routing.progress import METERS_PER_MILE, Milestone, build_milestones

BASE_URL = "https://api.tomtom.com"
# TomTom stops calculating a route after about 30 seconds.
TIMEOUT = httpx.Timeout(35, connect=5)
KG_PER_LB = 0.45359237
# How close the truck must pass to a detour point, which is rarely on a road itself.
VIA_RADIUS_METERS = 20_000

MAX_MAIN_ROADS = 3
MAIN_ROAD_MIN_SHARE = 0.05


class TomTomError(Exception):
    """TomTom could not be reached or rejected the request."""


class NoRouteError(TomTomError):
    """TomTom found no truck route between the two places."""


@dataclass(frozen=True)
class Coordinate:
    lat: float
    lon: float


@dataclass(frozen=True)
class Place:
    label: str
    position: Coordinate


@dataclass(frozen=True)
class Route:
    distance_miles: float
    duration_minutes: float
    main_roads: tuple[str, ...]
    path: LineString
    milestones: list[Milestone]


@dataclass(frozen=True)
class Truck:
    departure: datetime
    # None routes without weight limits.
    gross_weight_lb: float | None


def _get(path: str, params: dict[str, Any]) -> dict[str, Any]:
    # `from None` keeps the request URL, which contains the API key, out of tracebacks.
    try:
        response = httpx.get(
            f"{BASE_URL}{path}",
            params={**params, "key": settings.TOMTOM_API_KEY},
            timeout=TIMEOUT,
        )
    except httpx.HTTPError as error:
        raise TomTomError(f"TomTom request failed: {type(error).__name__}") from None

    if response.is_success:
        return response.json()
    if response.status_code == 400 and "NO_ROUTE_FOUND" in response.text:
        raise NoRouteError("No truck route found.")
    raise TomTomError(f"TomTom returned HTTP {response.status_code}")


def search_places(query: str, limit: int = 5) -> list[Place]:
    data = _get(
        f"/search/2/search/{quote(query, safe='')}.json",
        {"typeahead": "true", "countrySet": "US", "idxSet": "Geo,PAD,Addr,Str", "limit": limit},
    )
    return [
        Place(
            label=result["address"]["freeformAddress"],
            position=Coordinate(result["position"]["lat"], result["position"]["lon"]),
        )
        for result in data["results"]
    ]


def calculate_routes(
    origin: Coordinate,
    destination: Coordinate,
    truck: Truck,
    *,
    route_type: str = "fastest",
    alternatives: int = 0,
    via: Coordinate | None = None,
) -> list[Route]:
    stops = [f"{origin.lat},{origin.lon}", f"{destination.lat},{destination.lon}"]
    if via:
        stops.insert(1, f"circle({via.lat:.5f},{via.lon:.5f},{VIA_RADIUS_METERS})")
    locations = ":".join(stops)
    params = (
        {}
        if truck.gross_weight_lb is None
        else {"vehicleWeight": round(truck.gross_weight_lb * KG_PER_LB)}
    )
    data = _get(
        f"/routing/1/calculateRoute/{locations}/json",
        {
            **params,
            "travelMode": "truck",
            "vehicleCommercial": "true",
            "routeType": route_type,
            "maxAlternatives": alternatives,
            "instructionsType": "coded",
            "departAt": truck.departure.isoformat(timespec="seconds"),
            "extendedRouteRepresentation": ["distance", "travelTime"],
        },
    )
    return [_parse_route(route) for route in data["routes"]]


def _parse_route(data: dict[str, Any]) -> Route:
    points = [
        (point["longitude"], point["latitude"]) for leg in data["legs"] for point in leg["points"]
    ]
    return Route(
        distance_miles=data["summary"]["lengthInMeters"] / METERS_PER_MILE,
        duration_minutes=data["summary"]["travelTimeInSeconds"] / 60,
        main_roads=_main_roads(data["guidance"]["instructions"], data["summary"]["lengthInMeters"]),
        path=simplify(points),
        milestones=build_milestones(points, data["progress"]),
    )


def _main_roads(instructions: list[dict[str, Any]], route_meters: int) -> tuple[str, ...]:
    """The numbered roads covering the most distance, in the order the truck reaches them."""
    meters_by_road: Counter[str] = Counter()
    for current, following in pairwise(instructions):
        if road_numbers := current.get("roadNumbers"):
            # "I-80 E" and "I-80 W" are the same road to a driver comparing routes.
            road = re.sub(r" [NSEW]$", "", road_numbers[0])
            meters_by_road[road] += (
                following["routeOffsetInMeters"] - current["routeOffsetInMeters"]
            )
    longest = {
        road
        for road, meters in meters_by_road.most_common(MAX_MAIN_ROADS)
        if meters >= route_meters * MAIN_ROAD_MIN_SHARE
    }
    return tuple(road for road in meters_by_road if road in longest)
