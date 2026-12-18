"""Summarises each route's risk and ranks routes from safest to least safe."""

from collections.abc import Sequence
from dataclasses import dataclass

from risk.classification import RiskLevel


@dataclass(frozen=True)
class RouteSegment:
    """A stretch of road represented by one weather checkpoint."""

    miles: float
    risk: RiskLevel


@dataclass(frozen=True)
class RouteSummary:
    route_id: str
    miles_by_risk: dict[RiskLevel, float]
    average_risk: float
    travel_minutes: float

    @property
    def is_travelable(self) -> bool:
        return self.miles_by_risk[RiskLevel.NO_TRAVEL] == 0


def summarise_route(
    route_id: str, segments: Sequence[RouteSegment], travel_minutes: float
) -> RouteSummary:
    """Average risk is weighted by miles, so uneven checkpoint spacing cannot skew it."""
    miles_by_risk = dict.fromkeys(RiskLevel, 0.0)
    for segment in segments:
        miles_by_risk[segment.risk] += segment.miles

    total_miles = sum(miles_by_risk.values())
    if total_miles <= 0:
        raise ValueError("A route needs at least one segment with a positive length.")

    weighted_risk = sum(level * miles for level, miles in miles_by_risk.items())
    return RouteSummary(
        route_id=route_id,
        miles_by_risk=miles_by_risk,
        average_risk=weighted_risk / total_miles,
        travel_minutes=travel_minutes,
    )


def _priority(route: RouteSummary) -> tuple[float, ...]:
    # Rounding stops floating-point noise from deciding what should be a tie.
    return (
        round(route.miles_by_risk[RiskLevel.NO_TRAVEL], 1),
        round(route.miles_by_risk[RiskLevel.SEVERE], 1),
        round(route.miles_by_risk[RiskLevel.HIGH], 1),
        round(route.average_risk, 2),
        route.travel_minutes,
    )


def rank_routes(routes: Sequence[RouteSummary]) -> list[RouteSummary]:
    return sorted(routes, key=lambda route: (not route.is_travelable, *_priority(route)))


def recommend_route(routes: Sequence[RouteSummary]) -> RouteSummary | None:
    """Returns the best route, or None when every route has a No Travel stretch."""
    return next((route for route in rank_routes(routes) if route.is_travelable), None)
