from django.test import SimpleTestCase

from recommendation.assessment import CheckpointInput, RouteInput, assess_trip, segment_miles
from risk.classification import RiskLevel, Weather

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel
CALM = Weather(wind_mph=5, rain_in_per_hr=0, snow_in_per_hr=0)
WINDY = Weather(wind_mph=40, rain_in_per_hr=0, snow_in_per_hr=0)
BLIZZARD = Weather(wind_mph=5, rain_in_per_hr=0, snow_in_per_hr=3.5)


def route(minutes, *weather_at_each_ten_miles):
    checkpoints = [
        CheckpointInput(index * 10, weather)
        for index, weather in enumerate(weather_at_each_ten_miles)
    ]
    return RouteInput(minutes, checkpoints)


class SegmentMilesTests(SimpleTestCase):
    def test_stretches_meet_halfway_and_add_up_to_the_route(self):
        self.assertEqual(segment_miles([0, 10, 20, 26]), [5, 10, 8, 3])
        self.assertEqual(sum(segment_miles([0, 25, 50, 62])), 62)


class AssessTripTests(SimpleTestCase):
    def test_scores_checkpoints_with_the_load_rules(self):
        light = assess_trip([route(60, CALM, WINDY, CALM)], load_weight_lb=35_000).routes[0]
        heavy = assess_trip([route(60, CALM, WINDY, CALM)], load_weight_lb=45_000).routes[0]

        self.assertEqual([risk.overall for risk in light.checkpoints], [LOW, HIGH, LOW])
        self.assertEqual(light.summary.miles_by_risk[HIGH], 10)
        self.assertEqual(heavy.checkpoints[1].overall, SEVERE)
        self.assertTrue(heavy.checkpoints[1].raised_by_load)

    def test_recommends_the_safer_route_and_says_why_the_other_lost(self):
        fast_but_windy = route(60, CALM, WINDY, CALM)
        slow_but_calm = route(90, CALM, CALM, CALM)
        result = assess_trip([fast_but_windy, slow_but_calm], load_weight_lb=45_000)

        self.assertEqual(result.recommended, 1)
        self.assertEqual([r.rank for r in result.routes], [2, 1])
        self.assertEqual([r.behind_on for r in result.routes], ["severe_miles", None])

    def test_travel_time_decides_between_equally_safe_routes(self):
        result = assess_trip([route(90, CALM, CALM), route(60, CALM, CALM)], load_weight_lb=0)
        self.assertEqual(result.recommended, 1)
        self.assertEqual(result.routes[0].behind_on, "travel_time")

    def test_a_no_travel_route_is_never_recommended_even_if_it_is_the_only_calm_one(self):
        closed = route(60, CALM, BLIZZARD, CALM)
        windy = route(600, WINDY, WINDY, WINDY)
        result = assess_trip([closed, windy], load_weight_lb=45_000)

        self.assertEqual(result.recommended, 1)
        self.assertEqual(result.routes[0].behind_on, "no_travel")
        self.assertEqual(result.routes[0].summary.miles_by_risk[NO_TRAVEL], 10)

    def test_recommends_nothing_when_every_route_has_a_no_travel_stretch(self):
        result = assess_trip([route(60, BLIZZARD, CALM), route(90, CALM, BLIZZARD)], 0)
        self.assertIsNone(result.recommended)
        self.assertEqual([r.rank for r in result.routes], [1, 2])

    def test_missing_weather_counts_as_unknown_miles_not_as_safe(self):
        result = assess_trip([route(60, CALM, None, CALM), route(90, None, None)], 0)
        partly, unknown = result.routes

        self.assertEqual((partly.unknown_miles, partly.summary.miles_by_risk[LOW]), (10, 10))
        self.assertIsNone(partly.checkpoints[1])
        self.assertIsNone(unknown.summary)
        self.assertIsNone(result.recommended)
        self.assertIsNone(partly.rank)


class RecommendationApiTests(SimpleTestCase):
    def post(self, body):
        return self.client.post("/api/recommendation/", body, content_type="application/json")

    def test_returns_risk_per_checkpoint_and_the_ranking(self):
        response = self.post(
            {
                "load_weight_lb": 45_000,
                "routes": [
                    {
                        "duration_minutes": 60,
                        "checkpoints": [[0, 5, 0, 0], [10, 40, 0, 0], [20, None]],
                    },
                    {"duration_minutes": 90, "checkpoints": [[0, 5, 0, 0], [20, 5, 0.3, 0]]},
                ],
            }
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        first, second = body["routes"]
        self.assertEqual(body["recommended"], 1)
        self.assertEqual(first["checkpoints"], [[0, 0, 0, 0, False], [3, 3, 0, 0, True], None])
        self.assertEqual((first["miles_by_risk"], first["unknown_miles"]), ([5, 0, 0, 10, 0], 5))
        self.assertEqual((first["rank"], first["behind_on"]), (2, "severe_miles"))
        self.assertEqual((second["miles_by_risk"], second["average_risk"]), ([10, 0, 10, 0, 0], 1))

    def test_rejects_bad_rows(self):
        for checkpoints in ([[0, 5, 0, 0]], [[0, 5, 0], [10, 5, 0, 0]], [[10, None], [0, None]]):
            with self.subTest(checkpoints=checkpoints):
                body = {
                    "load_weight_lb": 0,
                    "routes": [{"duration_minutes": 1, "checkpoints": checkpoints}],
                }
                self.assertEqual(self.post(body).status_code, 400)
