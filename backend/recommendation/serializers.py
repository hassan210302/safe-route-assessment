from itertools import pairwise

from rest_framework import serializers

from recommendation.assessment import (
    CheckpointInput,
    RouteAssessment,
    RouteInput,
    TripAssessment,
)
from risk.classification import RiskAssessment, RiskLevel, Weather

MAX_ROUTES = 5
MAX_CHECKPOINTS_PER_ROUTE = 700


class RouteInputSerializer(serializers.Serializer):
    duration_minutes = serializers.FloatField(min_value=0)
    # Rows of [miles, wind mph, rain in/hr, snow in/hr], or [miles, null] without weather.
    checkpoints = serializers.ListField(
        child=serializers.ListField(
            child=serializers.FloatField(min_value=0, allow_null=True), min_length=2, max_length=4
        ),
        min_length=2,
        max_length=MAX_CHECKPOINTS_PER_ROUTE,
    )

    def validate_checkpoints(self, rows: list[list[float | None]]) -> list[CheckpointInput]:
        checkpoints = []
        for miles, *weather in rows:
            if miles is None or (None in weather and weather != [None]) or len(weather) == 2:
                raise serializers.ValidationError("Each row needs miles and all three readings.")
            checkpoints.append(
                CheckpointInput(miles, None if weather == [None] else Weather(*weather))
            )
        if any(after.miles < before.miles for before, after in pairwise(checkpoints)):
            raise serializers.ValidationError("Checkpoints must be in travel order.")
        return checkpoints

    def validate(self, attrs) -> RouteInput:
        return RouteInput(attrs["duration_minutes"], attrs["checkpoints"])


class AssessmentRequestSerializer(serializers.Serializer):
    load_weight_lb = serializers.FloatField(min_value=0)
    routes = RouteInputSerializer(many=True, allow_empty=False, max_length=MAX_ROUTES)


def serialize_assessment(assessment: TripAssessment) -> dict:
    return {
        "recommended": assessment.recommended,
        "routes": [_serialize_route(route) for route in assessment.routes],
    }


def _serialize_route(route: RouteAssessment) -> dict:
    summary = route.summary
    return {
        # Rows of [overall, wind, rain, snow, raised by load], or null without weather.
        "checkpoints": [_serialize_risk(risk) if risk else None for risk in route.checkpoints],
        # Miles at Low, Moderate, High, Severe and No Travel.
        "miles_by_risk": [round(summary.miles_by_risk[level], 1) for level in RiskLevel]
        if summary
        else None,
        "average_risk": round(summary.average_risk, 2) if summary else None,
        "unknown_miles": round(route.unknown_miles, 1),
        "rank": route.rank,
        "behind_on": route.behind_on,
    }


def _serialize_risk(risk: RiskAssessment) -> list[int | bool]:
    return [int(risk.overall), int(risk.wind), int(risk.rain), int(risk.snow), risk.raised_by_load]
