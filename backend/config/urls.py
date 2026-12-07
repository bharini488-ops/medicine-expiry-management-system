"""Root URL configuration for Pharmacy Inventory & Expiry Management API."""
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    """Lightweight health probe endpoint."""
    return JsonResponse({"status": "ok", "service": "pharmacy-inventory-api"})


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/health/", health_check, name="health-check"),
    path("api/auth/", include("accounts.urls")),
    path("api/medicines/", include("medicines.urls")),
    path("api/inventory/", include("inventory.urls")),
    path("api/alerts/", include("alerts.urls")),
    path("api/reports/", include("reports.urls")),
]
