from datetime import UTC

from rest_framework import serializers

from weather.corridor import Corridor
from weather.services import Checkpoint

# Three coast-to-coast routes at 10 mile spacing need about 900.
MAX_CHECKPOINTS = 1500


class CheckpointSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    time = serializers.DateTimeField()

    def to_internal_value(self, data) -> Checkpoint:
        return Checkpoint(**super().to_internal_value(data))


class WeatherRequestSerializer(serializers.Serializer):
    checkpoints = CheckpointSerializer(many=True, allow_empty=False, max_length=MAX_CHECKPOINTS)


MAX_ROUTES = 5
MAX_POINTS_PER_ROUTE = 400


class CorridorRequestSerializer(serializers.Serializer):
    departure_time = serializers.DateTimeField()
    load_weight_lb = serializers.FloatField(min_value=0)
    # Each route as [lon, lat] pairs. A point every 25 miles is plenty.
    routes = serializers.ListField(
        child=serializers.ListField(
            child=serializers.ListField(
                child=serializers.FloatField(min_value=-180, max_value=180),
                min_length=2,
                max_length=2,
            ),
            min_length=2,
            max_length=MAX_POINTS_PER_ROUTE,
        ),
        min_length=1,
        max_length=MAX_ROUTES,
    )

    def validate(self, attrs) -> dict:
        return {
            "routes": [[(lon, lat) for lon, lat in route] for route in attrs["routes"]],
            "departure": attrs["departure_time"].astimezone(UTC),
            "load_weight_lb": attrs["load_weight_lb"],
        }


def serialize_corridor(corridor: Corridor) -> dict:
    grid = corridor.grid
    return {
        "grid": {
            "south": grid.south,
            "west": grid.west,
            "step": grid.step,
            "rows": grid.rows,
            "cols": grid.cols,
        },
        "start": corridor.start.isoformat(),
        # Rows of [row, column, risk level per hour as one character each].
        "cells": [
            [row, col, levels]
            for (row, col), levels in zip(grid.cells, corridor.levels, strict=True)
        ],
    }
