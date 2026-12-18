from django.urls import path

from weather.views import CheckpointWeatherView, CorridorRiskView

urlpatterns = [
    path("weather/", CheckpointWeatherView.as_view()),
    path("weather/corridor/", CorridorRiskView.as_view()),
]
