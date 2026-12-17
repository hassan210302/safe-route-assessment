from rest_framework import serializers

from routing.tomtom import Coordinate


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

    def validate(self, attrs):
        if attrs["origin"] == attrs["destination"]:
            raise serializers.ValidationError("Choose two different places.")
        return attrs


class RouteSerializer(serializers.Serializer):
    distance_miles = serializers.FloatField()
    duration_minutes = serializers.FloatField()
    main_roads = serializers.ListField(child=serializers.CharField())
    path = serializers.SerializerMethodField()

    def get_path(self, route) -> list[list[float]]:
        return [[round(lon, 5), round(lat, 5)] for lon, lat in route.path.coords]
