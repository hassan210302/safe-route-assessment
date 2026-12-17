from django.test import SimpleTestCase

from risk.classification import (
    RiskLevel,
    Weather,
    assess_risk,
    classify_rain,
    classify_snow,
    classify_wind,
)

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel


class ThresholdTests(SimpleTestCase):
    def assert_levels(self, classify, cases):
        for value, expected in cases:
            with self.subTest(value=value):
                self.assertEqual(classify(value), expected)

    def test_wind(self):
        self.assert_levels(
            classify_wind,
            [
                (0, LOW),
                (24.9, LOW),
                (25, MODERATE),
                (34.9, MODERATE),
                (35, HIGH),
                (44.9, HIGH),
                (45, SEVERE),
                (54.9, SEVERE),
                (55, NO_TRAVEL),
                (90, NO_TRAVEL),
            ],
        )

    def test_rain(self):
        self.assert_levels(
            classify_rain,
            [
                (0, LOW),
                (0.09, LOW),
                (0.10, MODERATE),
                (0.24, MODERATE),
                (0.25, HIGH),
                (0.49, HIGH),
                (0.50, SEVERE),
                (1.00, SEVERE),
                (1.01, NO_TRAVEL),
            ],
        )

    def test_snow(self):
        self.assert_levels(
            classify_snow,
            [
                (0, LOW),
                (0.49, LOW),
                (0.5, MODERATE),
                (0.99, MODERATE),
                (1.0, HIGH),
                (1.99, HIGH),
                (2.0, SEVERE),
                (3.0, SEVERE),
                (3.01, NO_TRAVEL),
            ],
        )


class LoadRuleTests(SimpleTestCase):
    def test_wind_and_load_combinations(self):
        cases = [
            (34.9, 80_000, MODERATE, False),
            (35, 40_000, HIGH, False),
            (35, 40_001, SEVERE, True),
            (44.9, 40_001, SEVERE, True),
            (45, 30_000, SEVERE, False),
            (45, 30_001, NO_TRAVEL, True),
            (54.9, 30_001, NO_TRAVEL, True),
            (55, 0, NO_TRAVEL, False),
        ]
        for wind, load, expected, raised in cases:
            with self.subTest(wind=wind, load=load):
                result = assess_risk(Weather(wind, 0, 0), load)
                self.assertEqual(result.overall, expected)
                self.assertEqual(result.raised_by_load, raised)

    def test_load_does_not_change_rain_or_snow_risk(self):
        result = assess_risk(Weather(0, 0.3, 2.5), 80_000)
        self.assertEqual((result.rain, result.snow), (HIGH, SEVERE))


class OverallRiskTests(SimpleTestCase):
    def test_worst_condition_wins(self):
        cases = [
            (Weather(50, 0.05, 0.1), SEVERE),
            (Weather(10, 0.6, 0.1), SEVERE),
            (Weather(10, 0.05, 1.5), HIGH),
            (Weather(10, 0.05, 0.1), LOW),
        ]
        for weather, expected in cases:
            with self.subTest(weather=weather):
                self.assertEqual(assess_risk(weather, 10_000).overall, expected)
