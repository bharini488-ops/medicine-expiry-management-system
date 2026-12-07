from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import MedicineBatchViewSet, StockSummaryView, StockTransactionListView

router = DefaultRouter()
router.register("batches", MedicineBatchViewSet, basename="medicine-batch")

urlpatterns = [
    path("transactions/", StockTransactionListView.as_view(), name="stock-transactions"),
    path("stock-summary/", StockSummaryView.as_view(), name="stock-summary"),
    path("", include(router.urls)),
]
