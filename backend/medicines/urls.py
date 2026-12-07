from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import MedicineCategoryViewSet, MedicineViewSet

router = DefaultRouter()
router.register("categories", MedicineCategoryViewSet, basename="medicine-category")
router.register("", MedicineViewSet, basename="medicine")

urlpatterns = [
    path("", include(router.urls)),
]
