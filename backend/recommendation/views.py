import time

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from recommendation.assessment import assess_trip
from recommendation.serializers import AssessmentRequestSerializer, serialize_assessment


class RecommendationView(APIView):
    """Scores each checkpoint's weather and returns the routes ranked by the brief's rules."""

    throttle_scope = "recommendation"

    def post(self, request: Request) -> Response:
        params = AssessmentRequestSerializer(data=request.data)
        params.is_valid(raise_exception=True)

        started = time.perf_counter()
        assessment = assess_trip(**params.validated_data)
        elapsed_ms = (time.perf_counter() - started) * 1000

        return Response({**serialize_assessment(assessment), "elapsed_ms": round(elapsed_ms, 2)})
