from django.urls import path

from weather.views import CheckpointWeatherView

urlpatterns = [
    path("weather/", CheckpointWeatherView.as_view()),
]
