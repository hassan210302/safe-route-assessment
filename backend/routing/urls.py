from django.urls import path

from routing.views import PlaceSearchView, RouteOptionsView

urlpatterns = [
    path("places/", PlaceSearchView.as_view()),
    path("routes/", RouteOptionsView.as_view()),
]
