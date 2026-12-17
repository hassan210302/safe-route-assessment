from unittest.mock import patch

import httpx
from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from shapely import LineString

from routing.geometry import shared_fraction
from routing.services import detour_points, find_route_options, select_routes
from routing.tomtom import Coordinate, Route, TomTomError, calculate_routes

NORTH = LineString([(0, 0), (5, 2), (10, 0)])
MIDDLE = LineString([(0, 0), (10, 0)])
SOUTH = LineString([(0, 0), (5, -2), (10, 0)])

DENVER = {"lat": 39.74, "lon": -104.99}
CHICAGO = {"lat": 41.88, "lon": -87.63}
TOMTOM_ROUTE = {
    "summary": {"lengthInMeters": 160_934.4, "travelTimeInSeconds": 7200},
    "legs": [
        {"points": [{"latitude": 39.74, "longitude": -104.99}]},
        {"points": [{"latitude": 41.88, "longitude": -87.63}]},
    ],
    "guidance": {
        "instructions": [
            {"routeOffsetInMeters": 0},
            {"routeOffsetInMeters": 1_000, "roadNumbers": ["I-76 E"]},
            {"routeOffsetInMeters": 41_000, "roadNumbers": ["I-80 E", "US-6 E"]},
            {"routeOffsetInMeters": 100_000, "roadNumbers": ["NE-2 S"]},
            {"routeOffsetInMeters": 101_000, "roadNumbers": ["I-80 N"]},
            {"routeOffsetInMeters": 160_934},
        ]
    },
}


def route(minutes, path):
    return Route(distance_miles=minutes, duration_minutes=minutes, main_roads=(), path=path)


def tomtom_returns(status, **kwargs):
    return patch("routing.tomtom.httpx.get", return_value=httpx.Response(status, **kwargs))


class SharedFractionTests(SimpleTestCase):
    def test_identical_and_separate_roads(self):
        self.assertAlmostEqual(shared_fraction(MIDDLE, MIDDLE), 1)
        self.assertLess(shared_fraction(NORTH, SOUTH), 0.05)


class SelectRoutesTests(SimpleTestCase):
    def test_drops_near_duplicate_when_three_distinct_routes_exist(self):
        candidates = [route(70, SOUTH), route(51, MIDDLE), route(60, NORTH), route(50, MIDDLE)]
        minutes = [r.duration_minutes for r in select_routes(candidates)]
        self.assertEqual(minutes, [50, 60, 70])

    def test_fills_with_similar_routes_when_too_few_are_distinct(self):
        candidates = [route(60, NORTH), route(52, MIDDLE), route(51, MIDDLE), route(50, MIDDLE)]
        minutes = [r.duration_minutes for r in select_routes(candidates)]
        self.assertEqual(minutes, [50, 51, 60])


class FindRouteOptionsTests(SimpleTestCase):
    origin = Coordinate(0, 0)
    destination = Coordinate(0, 10)

    def find(self, alternatives, detours=()):
        def fake_calculate(origin, destination, *, route_type="fastest", alternatives=0, via=None):
            if via:
                self.vias.append(via)
                return list(detours)
            return list(found) if route_type == "fastest" else [route(51, MIDDLE)]

        found = alternatives
        self.vias = []
        with patch("routing.services.calculate_routes", side_effect=fake_calculate):
            return [r.duration_minutes for r in find_route_options(self.origin, self.destination)]

    def test_skips_detours_when_three_distinct_routes_exist(self):
        minutes = self.find([route(50, MIDDLE), route(60, NORTH), route(70, SOUTH)])
        self.assertEqual((minutes, self.vias), ([50, 60, 70], []))

    def test_detours_replace_a_near_duplicate(self):
        minutes = self.find([route(50, MIDDLE), route(60, NORTH)], detours=[route(70, SOUTH)])
        self.assertEqual(minutes, [50, 60, 70])
        self.assertEqual(len(self.vias), 2)

    def test_ignores_detours_that_take_far_longer(self):
        minutes = self.find([route(50, MIDDLE), route(60, NORTH)], detours=[route(71, SOUTH)])
        self.assertEqual(minutes, [50, 51, 60])

    def test_detour_points_sit_on_both_sides_of_the_direct_line(self):
        north, south = detour_points(self.origin, self.destination)
        self.assertAlmostEqual(north.lat, 1.5)
        self.assertAlmostEqual(south.lat, -1.5)
        self.assertAlmostEqual(north.lon, 5)


@override_settings(TOMTOM_API_KEY="secret-key")
class TomTomClientTests(SimpleTestCase):
    def test_parses_units_and_joins_legs(self):
        with tomtom_returns(200, json={"routes": [TOMTOM_ROUTE]}):
            [result] = calculate_routes(Coordinate(**DENVER), Coordinate(**CHICAGO))
        self.assertAlmostEqual(result.distance_miles, 100)
        self.assertEqual(result.duration_minutes, 120)
        self.assertEqual(result.main_roads, ("I-76", "I-80"))
        self.assertEqual(list(result.path.coords), [(-104.99, 39.74), (-87.63, 41.88)])

    def test_error_does_not_expose_api_key(self):
        failure = httpx.ConnectError("failed: https://api.tomtom.com?key=secret-key")
        with (
            patch("routing.tomtom.httpx.get", side_effect=failure),
            self.assertRaises(TomTomError) as caught,
        ):
            calculate_routes(Coordinate(**DENVER), Coordinate(**CHICAGO))
        self.assertNotIn("secret-key", str(caught.exception))


class RoutingApiTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def post_routes(self, origin, destination):
        body = {"origin": origin, "destination": destination}
        return self.client.post("/api/routes/", body, content_type="application/json")

    def test_returns_routes(self):
        with tomtom_returns(200, json={"routes": [TOMTOM_ROUTE]}):
            response = self.post_routes(DENVER, CHICAGO)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()[0]["path"], [[-104.99, 39.74], [-87.63, 41.88]])

    def test_rejects_same_place_and_invalid_coordinates(self):
        self.assertEqual(self.post_routes(DENVER, DENVER).status_code, 400)
        self.assertEqual(self.post_routes({"lat": 99, "lon": 0}, CHICAGO).status_code, 400)

    def test_reports_missing_route_and_outage(self):
        with tomtom_returns(400, text="NO_ROUTE_FOUND"):
            self.assertEqual(self.post_routes(DENVER, CHICAGO).status_code, 404)
        with tomtom_returns(500), self.assertLogs("routing.views", "WARNING"):
            self.assertEqual(self.post_routes(DENVER, CHICAGO).status_code, 502)

    def test_place_search_needs_three_characters(self):
        self.assertEqual(self.client.get("/api/places/", {"q": "de"}).status_code, 400)
