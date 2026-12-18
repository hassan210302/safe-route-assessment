from rest_framework import serializers

from weather.services import Checkpoint

# Three coast-to-coast routes at 10 mile spacing need about 900.
MAX_CHECKPOINTS = 1500


class CheckpointSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    time = serializers.DateTimeField()

    def to_internal_value(self, data) -> Checkpoint:
        return Checkpoint(**super().to_internal_value(data))


class WeatherRequestSerializer(serializers.Serializer):
    checkpoints = CheckpointSerializer(many=True, allow_empty=False, max_length=MAX_CHECKPOINTS)
