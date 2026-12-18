from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import httpx
from django.core.cache import cache
from django.test import SimpleTestCase

from weather.batching import MAX_CELLS_PER_BATCH, Batch, plan_batches
from weather.grid import Cell, bracketing_hours
from weather.open_meteo import HourlyWeather, WeatherError, fetch_batch
from weather.quota import LocationBudget
from weather.services import Checkpoint, Reading, reading_at, stream_weather

NOON = datetime(2026, 12, 18, 12, tzinfo=UTC)
CALM = HourlyWeather(wind_mph=10, gust_mph=15, rain_in=0, snow_in=0)
STORM = HourlyWeather(wind_mph=30, gust_mph=50, rain_in=0.4, snow_in=1.2)


def hours(count):
    return timedelta(hours=count)


class GridTests(SimpleTestCase):
    def test_nearby_places_share_a_cell_and_distant_ones_do_not(self):
        self.assertEqual(Cell.containing(39.74, -104.99), Cell.containing(39.76, -105.01))
        self.assertNotEqual(Cell.containing(39.74, -104.99), Cell.containing(39.84, -104.99))
        self.assertEqual(
            (Cell.containing(39.74, -104.99).lat, Cell(795, -2100).lon), (39.75, -105.0)
        )

    def test_bracketing_hours(self):
        self.assertEqual(bracketing_hours(NOON + timedelta(minutes=20)), (NOON, NOON + hours(1)))
        self.assertEqual(bracketing_hours(NOON), (NOON, NOON))


class PlanBatchesTests(SimpleTestCase):
    def test_groups_cells_reached_at_similar_times(self):
        needed = [(Cell(0, i), NOON + hours(i // 10)) for i in range(30)]
        [batch] = plan_batches(needed)
        self.assertEqual((len(batch.cells), batch.start, batch.end), (30, NOON, NOON + hours(2)))

    def test_splits_by_cell_count_and_time_span(self):
        crowded = [(Cell(0, i), NOON) for i in range(MAX_CELLS_PER_BATCH + 1)]
        self.assertEqual([len(b.cells) for b in plan_batches(crowded)], [MAX_CELLS_PER_BATCH, 1])

        spread = [(Cell(0, 0), NOON), (Cell(0, 1), NOON + hours(7))]
        self.assertEqual([b.start for b in plan_batches(spread)], [NOON, NOON + hours(7)])

    def test_a_cell_needed_hours_apart_is_fetched_as_two_short_windows(self):
        cell = Cell(0, 0)
        needed = [(cell, NOON), (cell, NOON + hours(1)), (cell, NOON + hours(20))]
        windows = [(b.start, b.end) for b in plan_batches(needed)]
        self.assertEqual(windows, [(NOON, NOON + hours(1)), (NOON + hours(20), NOON + hours(20))])

    def test_every_need_is_covered_exactly_once(self):
        needed = {(Cell(i % 7, i), NOON + hours(i % 50)) for i in range(400)}
        covered = [
            (cell, batch.start + hours(offset))
            for batch in plan_batches(needed)
            for cell in batch.cells
            for offset in range(int((batch.end - batch.start) / hours(1)) + 1)
        ]
        self.assertEqual(len(covered), len(set(covered)))
        self.assertLessEqual(needed, set(covered))


class ReadingAtTests(SimpleTestCase):
    def test_interpolates_wind_and_uses_the_hour_in_progress_for_the_rest(self):
        reading = reading_at(NOON + timedelta(minutes=15), CALM, STORM)
        self.assertEqual(reading, Reading(15, 50, 0.4, 1.2))

    def test_exact_hour(self):
        self.assertEqual(reading_at(NOON, STORM, STORM).wind_mph, 30)


class FetchBatchTests(SimpleTestCase):
    batch = Batch((Cell(795, -2100),), NOON, NOON + hours(1))
    hourly = {
        "time": ["2026-12-18T12:00", "2026-12-18T13:00"],
        "wind_speed_10m": [10, None],
        "wind_gusts_10m": [15, None],
        "rain": [0.1, None],
        "showers": [0.05, None],
        "snowfall": [0, None],
    }

    def fetch(self, status, **kwargs):
        response = httpx.Response(status, **kwargs)
        with patch("weather.open_meteo._client.get", return_value=response) as get:
            return fetch_batch(self.batch), get.call_args.kwargs["params"]

    def test_parses_single_location_adds_showers_and_keeps_gaps(self):
        forecast, params = self.fetch(200, json={"hourly": self.hourly})
        cell = self.batch.cells[0]
        self.assertAlmostEqual(forecast[cell, NOON].rain_in, 0.15)
        self.assertIsNone(forecast[cell, NOON + hours(1)])
        self.assertEqual((params["latitude"], params["longitude"]), ("39.75", "-105.0"))
        self.assertEqual(params["end_hour"], "2026-12-18T13:00")

    def test_rate_limit_gives_a_clear_message(self):
        with (
            patch("weather.open_meteo.time.sleep") as sleep,
            self.assertRaisesMessage(WeatherError, "Try again in a minute"),
        ):
            self.fetch(429)
        self.assertEqual(sleep.call_count, 2)

    def test_retries_after_a_rate_limit(self):
        responses = [httpx.Response(429), httpx.Response(200, json={"hourly": self.hourly})]
        with (
            patch("weather.open_meteo._client.get", side_effect=responses),
            patch("weather.open_meteo.time.sleep"),
        ):
            self.assertEqual(len(fetch_batch(self.batch)), 2)


class StreamWeatherTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.requests = []

    def fake_fetch(self, batch):
        self.requests.append(batch)
        if Cell(999, 999) in batch.cells:
            raise WeatherError("down")
        span = int((batch.end - batch.start) / hours(1)) + 1
        return {
            (cell, batch.start + hours(i)): None if cell == Cell(0, 0) else CALM
            for cell in batch.cells
            for i in range(span)
        }

    def stream(self, checkpoints):
        with patch("weather.services.fetch_batch", side_effect=self.fake_fetch):
            return list(stream_weather(checkpoints))

    def test_shared_cells_are_fetched_once_and_then_served_from_cache(self):
        same_place = [Checkpoint(39.74, -104.99, NOON), Checkpoint(39.76, -105.01, NOON)]
        [update] = self.stream(same_place)
        self.assertEqual(update.readings, {0: Reading(10, 15, 0, 0), 1: Reading(10, 15, 0, 0)})
        self.assertEqual(len(self.requests[0].cells), 1)

        self.stream(same_place)
        self.assertEqual(len(self.requests), 1)

    def test_reports_failures_and_missing_forecasts_without_losing_other_results(self):
        updates = self.stream(
            [
                Checkpoint(10, 10, NOON),
                Checkpoint(49.95, 49.95, NOON + hours(30)),
                Checkpoint(0, 0, NOON + hours(60)),
            ]
        )
        self.assertEqual(sorted(i for update in updates for i in update.readings), [0, 1, 2])
        by_index = {index: update for update in updates for index in update.readings}
        self.assertEqual(by_index[0].readings[0], Reading(10, 15, 0, 0))
        self.assertEqual(by_index[1].error, "down")
        self.assertIsNone(by_index[2].readings[2])
        self.assertEqual(by_index[2].error, "")

    def test_loads_the_first_checkpoints_and_defers_the_rest_until_the_limit_frees(self):
        now = [0.0]
        budget = LocationBudget(limit=2, window_seconds=60, clock=lambda: now[0])
        checkpoints = [Checkpoint(lat, 10, NOON) for lat in (10, 20, 30)]

        with patch("weather.quota.forecast_budget", budget):
            first = self.stream(checkpoints)
            now[0] = 60
            second = self.stream(checkpoints[2:])

        loaded = {
            index for update in first if update.retry_after is None for index in update.readings
        }
        self.assertEqual(loaded, {0, 1})
        self.assertEqual((first[-1].readings, first[-1].retry_after), ({2: None}, 60))
        self.assertEqual(second[0].readings, {0: Reading(10, 15, 0, 0)})


class LocationBudgetTests(SimpleTestCase):
    def test_grants_up_to_the_limit_and_frees_it_after_the_window(self):
        now = [0.0]
        budget = LocationBudget(limit=10, window_seconds=60, clock=lambda: now[0])
        self.assertEqual(budget.take(7), 7)
        now[0] = 20
        self.assertEqual(budget.take(7), 3)
        self.assertEqual(budget.take(1), 0)
        self.assertEqual(budget.seconds_until_free(), 40)
        now[0] = 60
        self.assertEqual(budget.take(20), 7)


class WeatherApiTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def post(self, checkpoints):
        return self.client.post(
            "/api/weather/", {"checkpoints": checkpoints}, content_type="application/json"
        )

    def test_streams_one_json_line_per_update(self):
        checkpoint = {"lat": 39.74, "lon": -104.99, "time": "2026-12-18T12:15:00Z"}
        forecast = {(Cell(795, -2100), NOON): CALM, (Cell(795, -2100), NOON + hours(1)): STORM}
        with patch("weather.services.fetch_batch", return_value=forecast):
            response = self.post([checkpoint])
            body = b"".join(response.streaming_content)
        self.assertEqual(body, b'{"readings":[[0,15.0,50,0.4,1.2]]}\n')

    def test_rejects_empty_and_invalid_requests(self):
        self.assertEqual(self.post([]).status_code, 400)
        self.assertEqual(self.post([{"lat": 99, "lon": 0, "time": "x"}]).status_code, 400)
