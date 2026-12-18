from django.urls import path

from recommendation.views import RecommendationView

urlpatterns = [
    path("recommendation/", RecommendationView.as_view()),
]
