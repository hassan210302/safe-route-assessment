"""Scores every checkpoint of a trip's routes and picks the route to recommend."""

from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise

from recommendation.ranking import (
    RouteSegment,
    RouteSummary,
    deciding_rule,
    rank_routes,
    summarise_route,
)
from risk.classification import RiskAssessment, Weather, assess_risk


@dataclass(frozen=True)
class CheckpointInput:
    miles: float
    # None when the weather for this checkpoint is not known.
    weather: Weather | None


@dataclass(frozen=True)
class RouteInput:
    travel_minutes: float
    checkpoints: Sequence[CheckpointInput]


@dataclass(frozen=True)
class RouteAssessment:
    checkpoints: list[RiskAssessment | None]
    # None when no checkpoint has weather yet.
    summary: RouteSummary | None
    unknown_miles: float
    # 1 is the best route. None until every route has a summary.
    rank: int | None
    # The rule on which this route loses to the recommended one.
    behind_on: str | None


@dataclass(frozen=True)
class TripAssessment:
    routes: list[RouteAssessment]
    # Position of the recommended route, or None when no route can be recommended.
    recommended: int | None


def assess_trip(routes: Sequence[RouteInput], load_weight_lb: float) -> TripAssessment:
    scored = [_score_route(index, route, load_weight_lb) for index, route in enumerate(routes)]
    summaries = [summary for _, summary, _ in scored]

    ranks: dict[str, int] = {}
    best = None
    if all(summaries):
        ranked = rank_routes(summaries)
        ranks = {summary.route_id: position for position, summary in enumerate(ranked, start=1)}
        best = ranked[0] if ranked[0].is_travelable else None

    return TripAssessment(
        routes=[
            RouteAssessment(
                checkpoints=risks,
                summary=summary,
                unknown_miles=unknown_miles,
                rank=ranks.get(str(index)),
                behind_on=deciding_rule(best, summary) if best and summary else None,
            )
            for index, (risks, summary, unknown_miles) in enumerate(scored)
        ],
        recommended=int(best.route_id) if best else None,
    )


def _score_route(
    index: int, route: RouteInput, load_weight_lb: float
) -> tuple[list[RiskAssessment | None], RouteSummary | None, float]:
    risks = [
        assess_risk(checkpoint.weather, load_weight_lb) if checkpoint.weather else None
        for checkpoint in route.checkpoints
    ]
    lengths = segment_miles([checkpoint.miles for checkpoint in route.checkpoints])
    segments = [
        RouteSegment(miles, risk.overall)
        for miles, risk in zip(lengths, risks, strict=True)
        if risk
    ]
    unknown_miles = sum(miles for miles, risk in zip(lengths, risks, strict=True) if not risk)
    has_known_miles = any(segment.miles > 0 for segment in segments)
    summary = (
        summarise_route(str(index), segments, route.travel_minutes) if has_known_miles else None
    )
    return risks, summary, unknown_miles


def segment_miles(checkpoint_miles: Sequence[float]) -> list[float]:
    """The stretch of road each checkpoint stands for.

    A checkpoint covers the road from halfway to the checkpoint before it to halfway to
    the one after it, so the stretches add up to the whole route with no overlap.
    """
    edges = [
        checkpoint_miles[0],
        *((before + after) / 2 for before, after in pairwise(checkpoint_miles)),
        checkpoint_miles[-1],
    ]
    return [end - start for start, end in pairwise(edges)]
