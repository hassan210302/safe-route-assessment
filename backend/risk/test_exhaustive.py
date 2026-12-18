"""Checks the risk engine against the brief's table over a grid of edge cases.

The expected level comes from `expected_risk`, a second, deliberately plain reading of
the brief that shares no code with the engine. Hand-written cases live in tests.py.
"""

from itertools import pairwise, product

from django.test import SimpleTestCase

from risk.classification import RiskLevel, Weather, assess_risk

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel

# Every cutoff in the brief, with a value just under, exactly on and just over it.
WINDS = (0, 10, 24, 24.9, 25, 25.1, 30, 34, 34.5, 34.9, 35, 35.1, 40, 44, 44.5, 44.9)
WINDS += (45, 45.1, 50, 54, 54.5, 54.9, 55, 55.1, 70, 120)
RAINS = (0, 0.05, 0.09, 0.10, 0.11, 0.24, 0.25, 0.26, 0.49, 0.50, 0.51, 0.99, 1.00, 1.01, 3)
SNOWS = (0, 0.2, 0.49, 0.5, 0.51, 0.99, 1.0, 1.01, 1.99, 2.0, 2.01, 2.99, 3.0, 3.01, 6)
LOADS = (0, 1, 20_000, 29_999, 30_000, 30_001, 35_000, 39_999, 40_000, 40_001, 45_000, 80_000)


def expected_risk(wind: float, rain: float, snow: float, load: float) -> RiskLevel:
    if wind >= 55:
        wind_risk = NO_TRAVEL
    elif wind >= 45:
        wind_risk = NO_TRAVEL if load > 30_000 else SEVERE
    elif wind >= 35:
        wind_risk = SEVERE if load > 40_000 else HIGH
    elif wind >= 25:
        wind_risk = MODERATE
    else:
        wind_risk = LOW

    if rain > 1.00:
        rain_risk = NO_TRAVEL
    elif rain >= 0.50:
        rain_risk = SEVERE
    elif rain >= 0.25:
        rain_risk = HIGH
    elif rain >= 0.10:
        rain_risk = MODERATE
    else:
        rain_risk = LOW

    if snow > 3.0:
        snow_risk = NO_TRAVEL
    elif snow >= 2.0:
        snow_risk = SEVERE
    elif snow >= 1.0:
        snow_risk = HIGH
    elif snow >= 0.5:
        snow_risk = MODERATE
    else:
        snow_risk = LOW

    return max(wind_risk, rain_risk, snow_risk)


def overall(wind: float, rain: float, snow: float, load: float) -> RiskLevel:
    return assess_risk(Weather(wind, rain, snow), load).overall


class ExhaustiveRiskTests(SimpleTestCase):
    def assert_matches_brief(self, cases) -> int:
        count = 0
        for wind, rain, snow, load in cases:
            with self.subTest(wind=wind, rain=rain, snow=snow, load=load):
                self.assertEqual(
                    overall(wind, rain, snow, load), expected_risk(wind, rain, snow, load)
                )
            count += 1
        return count

    def test_every_wind_cutoff_with_every_load_cutoff(self):
        count = self.assert_matches_brief((wind, 0, 0, load) for wind in WINDS for load in LOADS)
        self.assertEqual(count, 312)

    def test_every_rain_and_snow_cutoff_for_light_and_heavy_loads(self):
        cases = [(0, rain, 0, load) for rain in RAINS for load in (0, 80_000)]
        cases += [(0, 0, snow, load) for snow in SNOWS for load in (0, 80_000)]
        self.assertEqual(self.assert_matches_brief(cases), 60)

    def test_worst_condition_wins_in_every_combination(self):
        winds, rains, snows = (10, 30, 40, 50, 60), (0, 0.1, 0.3, 0.7, 1.5), (0, 0.6, 1.5, 2.5, 3.5)
        cases = product(winds, rains, snows, (20_000, 35_000, 45_000))
        self.assertEqual(self.assert_matches_brief(cases), 375)

    def test_risk_never_falls_when_any_input_rises(self):
        for values, build in (
            (WINDS, lambda value, load: (value, 0, 0, load)),
            (RAINS, lambda value, load: (0, value, 0, load)),
            (SNOWS, lambda value, load: (0, 0, value, load)),
        ):
            for load in LOADS:
                for lower, higher in pairwise(values):
                    with self.subTest(lower=lower, higher=higher, load=load):
                        self.assertLessEqual(
                            overall(*build(lower, load)), overall(*build(higher, load))
                        )
        for wind in WINDS:
            for lighter, heavier in pairwise(LOADS):
                with self.subTest(wind=wind, lighter=lighter, heavier=heavier):
                    self.assertLessEqual(overall(wind, 0, 0, lighter), overall(wind, 0, 0, heavier))

    def test_load_raises_wind_risk_only_and_is_reported(self):
        for wind, load in product(WINDS, LOADS):
            with self.subTest(wind=wind, load=load):
                unloaded = assess_risk(Weather(wind, 0, 0), 0)
                loaded = assess_risk(Weather(wind, 0, 0), load)
                self.assertEqual(loaded.raised_by_load, loaded.wind > unloaded.wind)
                self.assertEqual((loaded.rain, loaded.snow), (LOW, LOW))
