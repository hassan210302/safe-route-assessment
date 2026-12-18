import json
import math
from collections.abc import Iterator

from django.http import StreamingHttpResponse
from rest_framework.request import Request
from rest_framework.views import APIView

from weather.serializers import WeatherRequestSerializer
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
