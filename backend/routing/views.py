import logging

from rest_framework.exceptions import APIException, NotFound
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from routing import tomtom
from routing.serializers import (
    PlaceSearchSerializer,
    PlaceSerializer,
    RouteOptionsSerializer,
    RouteRequestSerializer,
)
from routing.services import find_route_options

logger = logging.getLogger(__name__)


class RoutingUnavailable(APIException):
    status_code = 502
    default_detail = "The map service is not responding. Try again in a moment."
    default_code = "routing_unavailable"


class PlaceSearchView(APIView):
    throttle_scope = "places"

    def get(self, request: Request) -> Response:
        params = PlaceSearchSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        try:
            places = tomtom.search_places(params.validated_data["q"])
        except tomtom.TomTomError as error:
            logger.warning("Place search failed: %s", error)
            raise RoutingUnavailable from error
        return Response(PlaceSerializer(places, many=True).data)


class RouteOptionsView(APIView):
    throttle_scope = "routes"

    def post(self, request: Request) -> Response:
        params = RouteRequestSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        try:
            options = find_route_options(**params.validated_data)
        except tomtom.NoRouteError as error:
            raise NotFound("No truck route connects these two places.") from error
        except tomtom.TomTomError as error:
            logger.warning("Route calculation failed: %s", error)
            raise RoutingUnavailable from error
        return Response(RouteOptionsSerializer(options).data)
