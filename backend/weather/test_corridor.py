from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase

from weather.corridor import (
    CHECKPOINT_RESERVE,
    FORECAST_HOURS,
    MAX_CELLS,
    CorridorDeferredError,
    build_grid,
    corridor_risk,
)
from weather.open_meteo import HourlyWeather, RateLimitedError
from weather.quota import LocationBudget

DEPARTURE = datetime(2026, 12, 18, 12, 40, tzinfo=UTC)
NOON = datetime(2026, 12, 18, 12, tzinfo=UTC)
SHORT_TRIP = [[(-121.5, 38.6), (-120.6, 39.3), (-119.8, 39.5)]]
COAST_TO_COAST = [[(-118.2 + i, 34.0 + i * 0.15) for i in range(45)]]
CALM = HourlyWeather(wind_mph=5, gust_mph=8, rain_in=0, snow_in=0)
WINDY = HourlyWeather(wind_mph=40, gust_mph=55, rain_in=0, snow_in=0)


class BuildGridTests(SimpleTestCase):
    def test_short_trip_gets_the_finest_grid_and_only_cells_near_the_route(self):
        grid = build_grid(SHORT_TRIP)
        self.assertEqual(grid.step, 0.2)
        self.assertLessEqual(len(grid.cells), MAX_CELLS)
        self.assertLess(len(grid.cells), grid.rows * grid.cols)
        # A cell on the route is in; the corner of the bounding box far from it is not.
        on_route = (round((38.6 - grid.south) / 0.2), round((-121.4 - grid.west) / 0.2))
        self.assertIn(on_route, grid.cells)
        self.assertNotIn((0, grid.cols - 1), grid.cells)

    def test_long_trip_coarsens_the_grid_to_stay_within_the_cap(self):
        grid = build_grid(COAST_TO_COAST)
        self.assertGreater(grid.step, 0.2)
        self.assertLessEqual(len(grid.cells), MAX_CELLS)
        self.assertGreater(len(grid.cells), MAX_CELLS // 3)

    def test_the_same_trip_always_gives_the_same_grid(self):
        grid = build_grid(SHORT_TRIP)
        self.assertEqual(grid, build_grid(SHORT_TRIP))
        # Centres sit on whole multiples of the step, whatever the route's exact position.
        self.assertAlmostEqual(grid.south / grid.step, round(grid.south / grid.step))


class CorridorRiskTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.requests = []
        self.budget = LocationBudget(limit=550, window_seconds=60)
        patcher = patch("weather.quota.forecast_budget", self.budget)
        patcher.start()
        self.addCleanup(patcher.stop)

    def fake_fetch(self, batch):
        self.requests.append(batch)
        hours = int((batch.end - batch.start) / timedelta(hours=1)) + 1
        return {
            # Wind picks up at hour 10 everywhere.
            (cell, batch.start + timedelta(hours=i)): WINDY if i >= 10 else CALM
            for cell in batch.cells
            for i in range(hours)
        }

    def corridor(self, load=35_000, fetch=None):
        with patch("weather.corridor.fetch_batch", side_effect=fetch or self.fake_fetch):
            return corridor_risk(SHORT_TRIP, DEPARTURE, load)

    def test_returns_a_risk_level_for_each_cell_and_hour_from_the_departure_hour(self):
        corridor = self.corridor()
        self.assertEqual(corridor.start, NOON)
        self.assertEqual(len(corridor.levels), len(corridor.grid.cells))
        self.assertEqual(corridor.levels[0], "0" * 10 + "2" * (FORECAST_HOURS - 9))
        self.assertTrue(
            all(batch.end - batch.start == timedelta(hours=48) for batch in self.requests)
        )

    def test_the_load_rules_apply_and_a_second_load_reuses_the_cached_forecast(self):
        self.corridor(load=35_000)
        requests_made = len(self.requests)
        heavy = self.corridor(load=45_000)
        self.assertEqual(heavy.levels[0][10], "3")
        self.assertEqual(len(self.requests), requests_made)

    def test_spends_one_location_per_cell_in_few_requests(self):
        corridor = self.corridor()
        cells = len(corridor.grid.cells)
        self.assertEqual(sum(len(batch.cells) for batch in self.requests), cells)
        self.assertLessEqual(len(self.requests), -(-cells // 50))
        self.assertEqual(self.budget.take(550), 550 - cells)

    def test_waits_when_it_would_eat_into_the_checkpoint_reserve(self):
        self.budget.take(550 - CHECKPOINT_RESERVE)
        with self.assertRaises(CorridorDeferredError) as deferred:
            self.corridor()
        self.assertEqual(self.requests, [])
        self.assertGreater(deferred.exception.retry_after, 0)

    def test_a_rate_limit_defers_the_whole_grid_and_caches_nothing(self):
        def refuse(batch):
            raise RateLimitedError("limit")

        with self.assertRaises(CorridorDeferredError):
            self.corridor(fetch=refuse)
        self.corridor()
        self.assertGreater(len(self.requests), 0)

    def test_hours_without_a_forecast_are_marked_unknown(self):
        def half(batch):
            forecast = self.fake_fetch(batch)
            return {
                key: (None if key[1] > NOON + timedelta(hours=24) else value)
                for key, value in forecast.items()
            }

        self.assertTrue(self.corridor(fetch=half).levels[0].endswith("-" * 24))


class CorridorApiTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def post(self, routes):
        body = {"departure_time": DEPARTURE.isoformat(), "load_weight_lb": 35_000, "routes": routes}
        return self.client.post("/api/weather/corridor/", body, content_type="application/json")

    def test_returns_the_grid_and_levels(self):
        calm = lambda batch: {  # noqa: E731
            (cell, batch.start + timedelta(hours=i)): CALM
            for cell in batch.cells
            for i in range(49)
        }
        with patch("weather.corridor.fetch_batch", side_effect=calm):
            response = self.post([[list(point) for point in SHORT_TRIP[0]]])
        body = response.json()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(body["start"], "2026-12-18T12:00:00+00:00")
        self.assertEqual(body["grid"]["step"], 0.2)
        row, col, levels = body["cells"][0]
        self.assertEqual(
            (levels, row < body["grid"]["rows"], col < body["grid"]["cols"]), ("0" * 49, True, True)
        )

    def test_answers_202_when_deferred_and_400_for_bad_input(self):
        with patch("weather.views.corridor_risk", side_effect=CorridorDeferredError(12.2)):
            response = self.post([[[-121.5, 38.6], [-119.8, 39.5]]])
        self.assertEqual((response.status_code, response.json()), (202, {"retry_after": 13}))
        self.assertEqual(self.post([[[-121.5, 38.6]]]).status_code, 400)
