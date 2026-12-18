from django.test import SimpleTestCase

from recommendation.ranking import RouteSegment, rank_routes, recommend_route, summarise_route
from risk.classification import RiskLevel

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel


def route(route_id, minutes, *segments):
    return summarise_route(route_id, [RouteSegment(*segment) for segment in segments], minutes)


class SummariseRouteTests(SimpleTestCase):
    def test_totals_miles_and_weights_average_by_distance(self):
        summary = route("a", 60, (75, LOW), (10, HIGH), (15, HIGH))
        self.assertEqual(summary.miles_by_risk[HIGH], 25)
        self.assertEqual(summary.average_risk, 0.5)

    def test_rejects_route_without_distance(self):
        with self.assertRaises(ValueError):
            summarise_route("a", [], 60)


class RecommendRouteTests(SimpleTestCase):
    def assert_recommends(self, expected_id, *routes):
        for ordering in (routes, routes[::-1]):
            self.assertEqual(recommend_route(ordering).route_id, expected_id)

    def test_fewest_severe_miles_beats_everything_below_it(self):
        self.assert_recommends(
            "safe",
            route("fast", 60, (90, LOW), (10, SEVERE)),
            route("safe", 300, (100, HIGH)),
        )

    def test_fewest_high_miles_breaks_severe_tie(self):
        self.assert_recommends(
            "safe",
            route("fast", 60, (90, LOW), (10, HIGH)),
            route("safe", 300, (100, MODERATE)),
        )

    def test_lowest_average_risk_breaks_high_tie(self):
        self.assert_recommends(
            "safe",
            route("fast", 60, (50, LOW), (50, MODERATE)),
            route("safe", 300, (90, LOW), (10, MODERATE)),
        )

    def test_shortest_time_breaks_full_tie(self):
        self.assert_recommends("fast", route("slow", 61, (100, LOW)), route("fast", 60, (100, LOW)))

    def test_route_with_no_travel_stretch_is_never_recommended(self):
        self.assert_recommends(
            "open",
            route("closed", 60, (99, LOW), (1, NO_TRAVEL)),
            route("open", 300, (100, SEVERE)),
        )

    def test_no_recommendation_when_every_route_is_closed(self):
        closed = [route("a", 60, (5, NO_TRAVEL)), route("b", 50, (9, NO_TRAVEL))]
        self.assertIsNone(recommend_route(closed))
        self.assertEqual([r.route_id for r in rank_routes(closed)], ["a", "b"])
