"""Weather and load rules that turn checkpoint conditions into a risk level."""

from bisect import bisect_right
from dataclasses import dataclass
from enum import IntEnum


class RiskLevel(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


# Lower bounds of Moderate, High and Severe. A value on a shared boundary takes the higher risk.
WIND_BOUNDS_MPH = (25, 35, 45)
RAIN_BOUNDS_IN_PER_HR = (0.10, 0.25, 0.50)
SNOW_BOUNDS_IN_PER_HR = (0.5, 1.0, 2.0)

WIND_NO_TRAVEL_MPH = 55
RAIN_NO_TRAVEL_ABOVE_IN_PER_HR = 1.00
SNOW_NO_TRAVEL_ABOVE_IN_PER_HR = 3.0

HIGH_WIND_LOAD_LIMIT_LB = 40_000
SEVERE_WIND_LOAD_LIMIT_LB = 30_000


@dataclass(frozen=True)
class Weather:
    wind_mph: float
    rain_in_per_hr: float
    snow_in_per_hr: float


@dataclass(frozen=True)
class RiskAssessment:
    """Risk per condition. `wind` already includes the load rules."""

    wind: RiskLevel
    rain: RiskLevel
    snow: RiskLevel
    raised_by_load: bool

    @property
    def overall(self) -> RiskLevel:
        return max(self.wind, self.rain, self.snow)


def classify_wind(wind_mph: float) -> RiskLevel:
    if wind_mph >= WIND_NO_TRAVEL_MPH:
        return RiskLevel.NO_TRAVEL
    return RiskLevel(bisect_right(WIND_BOUNDS_MPH, wind_mph))


def classify_rain(rain_in_per_hr: float) -> RiskLevel:
    if rain_in_per_hr > RAIN_NO_TRAVEL_ABOVE_IN_PER_HR:
        return RiskLevel.NO_TRAVEL
    return RiskLevel(bisect_right(RAIN_BOUNDS_IN_PER_HR, rain_in_per_hr))


def classify_snow(snow_in_per_hr: float) -> RiskLevel:
    if snow_in_per_hr > SNOW_NO_TRAVEL_ABOVE_IN_PER_HR:
        return RiskLevel.NO_TRAVEL
    return RiskLevel(bisect_right(SNOW_BOUNDS_IN_PER_HR, snow_in_per_hr))


def apply_load_rules(wind_risk: RiskLevel, load_weight_lb: float) -> RiskLevel:
    if wind_risk == RiskLevel.SEVERE and load_weight_lb > SEVERE_WIND_LOAD_LIMIT_LB:
        return RiskLevel.NO_TRAVEL
    if wind_risk == RiskLevel.HIGH and load_weight_lb > HIGH_WIND_LOAD_LIMIT_LB:
        return RiskLevel.SEVERE
    return wind_risk


def assess_risk(weather: Weather, load_weight_lb: float) -> RiskAssessment:
    base_wind_risk = classify_wind(weather.wind_mph)
    wind_risk = apply_load_rules(base_wind_risk, load_weight_lb)
    return RiskAssessment(
        wind=wind_risk,
        rain=classify_rain(weather.rain_in_per_hr),
        snow=classify_snow(weather.snow_in_per_hr),
        raised_by_load=wind_risk > base_wind_risk,
    )
