import json
import math
from collections.abc import Iterator

from django.http import StreamingHttpResponse
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from weather.corridor import CorridorDeferredError, corridor_risk
from weather.open_meteo import WeatherError
from weather.serializers import (
    CorridorRequestSerializer,
    WeatherRequestSerializer,
    serialize_corridor,
)
from weather.services import Checkpoint, Update, stream_weather


class CheckpointWeatherView(APIView):
    """Streams one JSON object per line, so the page can show results as they arrive.

    Each line is {"readings": [[index, wind, gust, rain, snow], ...]}, where a row of
    [index, null] means the forecast does not reach that time,
    {"failed": [index, ...], "detail": "..."}, or
    {"deferred": [index, ...], "retry_after": seconds} for checkpoints that must wait for
    the forecast service's limit and should be requested again.
    """

    throttle_scope = "weather"

    def post(self, request: Request) -> StreamingHttpResponse:
        params = WeatherRequestSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        lines = _encode(params.validated_data["checkpoints"])
        return StreamingHttpResponse(lines, content_type="application/x-ndjson")


class CorridorRiskView(APIView):
    """Risk levels over the trip corridor for the 48 hours after departure.

    Answers 202 with {"retry_after": seconds} when the forecast limit is needed for
    checkpoint weather first.
    """

    throttle_scope = "corridor"

    def post(self, request: Request) -> Response:
        params = CorridorRequestSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        try:
            corridor = corridor_risk(**params.validated_data)
        except CorridorDeferredError as error:
            return Response({"retry_after": math.ceil(error.retry_after)}, status=202)
        except WeatherError as error:
            return Response({"detail": str(error)}, status=502)
        return Response(serialize_corridor(corridor))


def _encode(checkpoints: list[Checkpoint]) -> Iterator[str]:
    for update in stream_weather(checkpoints):
        yield json.dumps(_to_message(update), separators=(",", ":")) + "\n"


def _to_message(update: Update) -> dict:
    if update.retry_after is not None:
        return {"deferred": sorted(update.readings), "retry_after": math.ceil(update.retry_after)}
    if update.error:
        return {"failed": sorted(update.readings), "detail": update.error}
    return {
        "readings": [
            [index, None]
            if reading is None
            else [
                index,
                round(reading.wind_mph, 1),
                round(reading.gust_mph, 1),
                round(reading.rain_in_per_hr, 3),
                round(reading.snow_in_per_hr, 3),
            ]
            for index, reading in sorted(update.readings.items())
        ]
    }
