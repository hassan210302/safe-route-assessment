from datetime import timedelta
from unittest.mock import patch

import httpx
from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from django.utils import timezone
from shapely import LineString

from routing.geometry import shared_fraction
from routing.progress import build_milestones
from routing.services import detour_points, find_route_options, select_routes
from routing.tomtom import (
    Coordinate,
    NoRouteError,
    Route,
    TomTomError,
    Truck,
    calculate_routes,
)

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
    "progress": [{"pointIndex": 1, "distanceInMeters": 160_934, "travelTimeInSeconds": 7200}],
}
TRUCK = Truck(departure=timezone.now(), gross_weight_lb=70_000)


def route(minutes, path):
    return Route(
        distance_miles=minutes, duration_minutes=minutes, main_roads=(), path=path, milestones=[]
    )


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
    too_heavy = False

    def find(self, alternatives, detours=()):
        def fake_calculate(origin, destination, truck, *, route_type="fastest", **options):
            if truck.gross_weight_lb and self.too_heavy:
                raise NoRouteError
            if via := options.get("via"):
                self.vias.append(via)
                return list(detours)
            return list(found) if route_type == "fastest" else [route(51, MIDDLE)]

        found = alternatives
        self.vias = []
        with patch("routing.services.calculate_routes", side_effect=fake_calculate):
            self.options = find_route_options(self.origin, self.destination, TRUCK)
        return [r.duration_minutes for r in self.options.routes]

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

    def test_ignores_weight_limits_when_no_road_can_carry_the_truck(self):
        self.too_heavy = True
        minutes = self.find([route(50, MIDDLE), route(60, NORTH), route(70, SOUTH)])
        self.assertEqual(minutes, [50, 60, 70])
        self.assertTrue(self.options.weight_limits_ignored)

    def test_detour_points_sit_on_both_sides_of_the_direct_line(self):
        north, south = detour_points(self.origin, self.destination)
        self.assertAlmostEqual(north.lat, 1.5)
        self.assertAlmostEqual(south.lat, -1.5)
        self.assertAlmostEqual(north.lon, 5)


@override_settings(TOMTOM_API_KEY="secret-key")
class TomTomClientTests(SimpleTestCase):
    def test_parses_units_and_joins_legs(self):
        with tomtom_returns(200, json={"routes": [TOMTOM_ROUTE]}):
            [result] = calculate_routes(Coordinate(**DENVER), Coordinate(**CHICAGO), TRUCK)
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
            calculate_routes(Coordinate(**DENVER), Coordinate(**CHICAGO), TRUCK)
        self.assertNotIn("secret-key", str(caught.exception))


class RoutingApiTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def post_routes(self, origin, destination, departure=None, load=35_000):
        body = {
            "origin": origin,
            "destination": destination,
            "departure_time": (departure or timezone.now()).isoformat(),
            "load_weight_lb": load,
        }
        return self.client.post("/api/routes/", body, content_type="application/json")

    def test_returns_routes(self):
        with tomtom_returns(200, json={"routes": [TOMTOM_ROUTE]}):
            response = self.post_routes(DENVER, CHICAGO)
        self.assertEqual(response.status_code, 200)
        [found] = response.json()["routes"]
        self.assertEqual(found["path"], [[-104.99, 39.74], [-87.63, 41.88]])
        self.assertEqual(found["milestones"][-1][2:], [100.0, 120.0])
        self.assertFalse(response.json()["weight_limits_ignored"])

    def test_rejects_same_place_and_invalid_coordinates(self):
        self.assertEqual(self.post_routes(DENVER, DENVER).status_code, 400)
        self.assertEqual(self.post_routes({"lat": 99, "lon": 0}, CHICAGO).status_code, 400)

    def test_rejects_bad_departure_times_and_negative_load(self):
        now = timezone.now()
        for departure in (now - timedelta(hours=1), now + timedelta(days=8)):
            response = self.post_routes(DENVER, CHICAGO, departure=departure)
            self.assertEqual(response.status_code, 400)
        self.assertEqual(self.post_routes(DENVER, CHICAGO, load=-1).status_code, 400)

    def test_reports_missing_route_and_outage(self):
        with tomtom_returns(400, text="NO_ROUTE_FOUND"):
            self.assertEqual(self.post_routes(DENVER, CHICAGO).status_code, 404)
        with tomtom_returns(500), self.assertLogs("routing.views", "WARNING"):
            self.assertEqual(self.post_routes(DENVER, CHICAGO).status_code, 502)

    def test_place_search_needs_three_characters(self):
        self.assertEqual(self.client.get("/api/places/", {"q": "de"}).status_code, 400)


class BuildMilestonesTests(SimpleTestCase):
    def test_spaces_milestones_and_interpolates_time(self):
        # A straight road along the equator: the first 8 km at 16 m/s, the rest at 32 m/s.
        points = [(lon / 100, 0) for lon in range(21)]
        progress = [
            {"pointIndex": 8, "distanceInMeters": 8_000, "travelTimeInSeconds": 500},
            {"pointIndex": 20, "distanceInMeters": 20_000, "travelTimeInSeconds": 875},
        ]
        start, first, second, end = build_milestones(points, progress)

        self.assertEqual((start.miles, start.minutes, start.lon), (0, 0, 0))
        self.assertAlmostEqual(first.miles, 5)
        self.assertAlmostEqual(first.lon, 0.0805, places=3)
        self.assertAlmostEqual(first.minutes, (500 + 46.72 / 32) / 60, places=3)
        self.assertAlmostEqual(second.miles, 10)
        self.assertAlmostEqual(end.miles, 12.43, places=2)
        self.assertAlmostEqual(end.minutes, 875 / 60)
        self.assertAlmostEqual(end.lon, 0.2)
