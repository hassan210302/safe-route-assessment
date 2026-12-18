from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from routing.tomtom import Coordinate, Truck

# Tractor plus empty 53 ft trailer. TomTom needs the total weight to apply road limits.
EMPTY_TRUCK_WEIGHT_LB = 35_000
# The weather forecast reaches 16 days, and the longest trips take about four.
MAX_DAYS_AHEAD = 7
# Lets a form filled in a few minutes ago still count as leaving now.
PAST_GRACE = timedelta(minutes=15)


class CoordinateSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)

    def to_internal_value(self, data) -> Coordinate:
        return Coordinate(**super().to_internal_value(data))


class PlaceSearchSerializer(serializers.Serializer):
    q = serializers.CharField(min_length=3, max_length=120)


class PlaceSerializer(serializers.Serializer):
    label = serializers.CharField()
    position = CoordinateSerializer()


class RouteRequestSerializer(serializers.Serializer):
    origin = CoordinateSerializer()
    destination = CoordinateSerializer()
    departure_time = serializers.DateTimeField()
    load_weight_lb = serializers.FloatField(min_value=0)

    def validate_departure_time(self, value):
        now = timezone.now()
        if value < now - PAST_GRACE:
            raise serializers.ValidationError("Departure time is in the past.")
        if value > now + timedelta(days=MAX_DAYS_AHEAD):
            raise serializers.ValidationError(
                f"Departure must be within {MAX_DAYS_AHEAD} days, the reach of the forecast."
            )
        return max(value, now)

    def validate(self, attrs):
        if attrs["origin"] == attrs["destination"]:
            raise serializers.ValidationError("Choose two different places.")
        return {
            "origin": attrs["origin"],
            "destination": attrs["destination"],
            "truck": Truck(
                departure=attrs["departure_time"],
                gross_weight_lb=attrs["load_weight_lb"] + EMPTY_TRUCK_WEIGHT_LB,
            ),
        }


class RouteSerializer(serializers.Serializer):
    distance_miles = serializers.FloatField()
    duration_minutes = serializers.FloatField()
    main_roads = serializers.ListField(child=serializers.CharField())
    path = serializers.SerializerMethodField()

    milestones = serializers.SerializerMethodField()

    def get_path(self, route) -> list[list[float]]:
        return [[round(lon, 5), round(lat, 5)] for lon, lat in route.path.coords]

    def get_milestones(self, route) -> list[list[float]]:
        """Rows of [lon, lat, miles from start, minutes from departure]."""
        return [
            [round(m.lon, 4), round(m.lat, 4), round(m.miles, 1), round(m.minutes, 1)]
            for m in route.milestones
        ]


class RouteOptionsSerializer(serializers.Serializer):
    routes = RouteSerializer(many=True)
    weight_limits_ignored = serializers.BooleanField()
