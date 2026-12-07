"""API views for MedicineBatch management, Stock Adjustments, and Stock Summary."""
from datetime import timedelta
from django.db.models import F, IntegerField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsPharmacyOwner
from alerts.models import SystemSettings
from medicines.models import Medicine
from .models import MedicineBatch, StockTransaction
from .serializers import (
    MedicineBatchSerializer,
    StockAdjustmentSerializer,
    StockTransactionSerializer,
)
from .services import adjust_batch_stock, create_medicine_batch


class InventoryPagination(PageNumberPagination):
    page_size = 15
    page_size_query_param = "page_size"
    max_page_size = 100


class MedicineBatchViewSet(viewsets.ModelViewSet):
    """CRUD and stock adjustment operations for individual medicine batches."""

    permission_classes = [IsPharmacyOwner]
    serializer_class = MedicineBatchSerializer
    pagination_class = InventoryPagination

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["settings_obj"] = SystemSettings.get_solo()
        return ctx

    def get_queryset(self):
        settings_obj = SystemSettings.get_solo()
        today = timezone.localdate()

        qs = MedicineBatch.objects.select_related("medicine", "medicine__category")

        medicine_id = self.request.query_params.get("medicine")
        if medicine_id:
            qs = qs.filter(medicine_id=medicine_id)

        category_id = self.request.query_params.get("category")
        if category_id:
            qs = qs.filter(medicine__category_id=category_id)

        in_stock_only = self.request.query_params.get("in_stock_only")
        if in_stock_only == "true":
            qs = qs.filter(available_quantity__gt=0)

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(batch_number__icontains=search)
                | Q(medicine__name__icontains=search)
                | Q(medicine__generic_name__icontains=search)
                | Q(supplier_name__icontains=search)
            )

        expiry_status = (self.request.query_params.get("expiry_status") or "").strip().upper()
        crit_end = today + timedelta(days=settings_obj.critical_expiry_days)
        warn_end = today + timedelta(days=settings_obj.warning_expiry_days)
        up_end = today + timedelta(days=settings_obj.upcoming_expiry_days)

        if expiry_status == "EXPIRED":
            qs = qs.filter(expiry_date__lt=today)
        elif expiry_status == "CRITICAL":
            qs = qs.filter(expiry_date__gte=today, expiry_date__lte=crit_end)
        elif expiry_status == "WARNING":
            qs = qs.filter(expiry_date__gt=crit_end, expiry_date__lte=warn_end)
        elif expiry_status == "UPCOMING":
            qs = qs.filter(expiry_date__gt=warn_end, expiry_date__lte=up_end)
        elif expiry_status == "NORMAL":
            qs = qs.filter(expiry_date__gt=up_end)
        elif expiry_status == "AT_RISK":
            qs = qs.filter(expiry_date__lte=up_end, available_quantity__gt=0)

        ordering = (self.request.query_params.get("ordering") or "expiry_date").strip()
        allowed = {
            "expiry_date": "expiry_date",
            "-expiry_date": "-expiry_date",
            "available_quantity": "available_quantity",
            "-available_quantity": "-available_quantity",
            "created_at": "created_at",
            "-created_at": "-created_at",
            "batch_number": "batch_number",
        }
        return qs.order_by(allowed.get(ordering, "expiry_date"), "id")

    def list(self, request, *args, **kwargs):
        if request.query_params.get("all") == "true":
            serializer = self.get_serializer(self.get_queryset(), many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        batch = create_medicine_batch(validated_data=serializer.validated_data)
        output = self.get_serializer(batch)
        return Response(output.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="adjust-stock")
    def adjust_stock(self, request, pk=None):
        batch = self.get_object()
        serializer = StockAdjustmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated_batch, tx = adjust_batch_stock(
            batch_id=batch.id,
            transaction_type=serializer.validated_data["transaction_type"],
            quantity=serializer.validated_data["quantity"],
            reason=serializer.validated_data["reason"],
            reference_note=serializer.validated_data.get("reference_note", ""),
        )
        return Response(
            {
                "batch": self.get_serializer(updated_batch).data,
                "transaction": StockTransactionSerializer(tx).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["get"], url_path="history")
    def history(self, request, pk=None):
        batch = self.get_object()
        txs = batch.transactions.select_related("medicine", "batch").all()
        return Response(StockTransactionSerializer(txs, many=True).data, status=status.HTTP_200_OK)


class StockTransactionListView(APIView):
    """Paginated global stock movement audit trail."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        qs = StockTransaction.objects.select_related("medicine", "batch").all()

        medicine_id = request.query_params.get("medicine")
        if medicine_id:
            qs = qs.filter(medicine_id=medicine_id)

        batch_id = request.query_params.get("batch")
        if batch_id:
            qs = qs.filter(batch_id=batch_id)

        tx_type = (request.query_params.get("transaction_type") or "").strip()
        if tx_type:
            qs = qs.filter(transaction_type=tx_type)

        start_date = request.query_params.get("start_date")
        if start_date:
            qs = qs.filter(created_at__date__gte=start_date)

        end_date = request.query_params.get("end_date")
        if end_date:
            qs = qs.filter(created_at__date__lte=end_date)

        search = (request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(medicine__name__icontains=search)
                | Q(batch__batch_number__icontains=search)
                | Q(reason__icontains=search)
                | Q(reference_note__icontains=search)
            )

        paginator = InventoryPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = StockTransactionSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)


class StockSummaryView(APIView):
    """Aggregate stock overview excluding expired stock from saleable inventory."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        today = timezone.localdate()
        settings_obj = SystemSettings.get_solo()

        total_saleable_units = (
            MedicineBatch.objects.filter(expiry_date__gte=today, available_quantity__gt=0).aggregate(
                total=Coalesce(Sum("available_quantity"), Value(0))
            )["total"]
        )
        total_expired_units = (
            MedicineBatch.objects.filter(expiry_date__lt=today, available_quantity__gt=0).aggregate(
                total=Coalesce(Sum("available_quantity"), Value(0))
            )["total"]
        )

        medicines_qs = (
            Medicine.objects.select_related("category")
            .annotate(
                saleable_stock=Coalesce(
                    Sum(
                        "batches__available_quantity",
                        filter=Q(batches__expiry_date__gte=today, batches__available_quantity__gt=0),
                    ),
                    Value(0),
                    output_field=IntegerField(),
                ),
                expired_stock=Coalesce(
                    Sum(
                        "batches__available_quantity",
                        filter=Q(batches__expiry_date__lt=today, batches__available_quantity__gt=0),
                    ),
                    Value(0),
                    output_field=IntegerField(),
                ),
            )
            .order_by("saleable_stock", "name")
        )

        low_stock_items = []
        out_of_stock_items = []
        near_expiry_stock_units = 0

        for med in medicines_qs:
            entry = {
                "id": med.id,
                "name": med.name,
                "generic_name": med.generic_name,
                "brand": med.brand,
                "category_name": med.category.name,
                "unit_type": med.unit_type,
                "minimum_stock_level": med.minimum_stock_level,
                "saleable_stock": med.saleable_stock,
                "expired_stock": med.expired_stock,
            }
            if med.saleable_stock == 0:
                out_of_stock_items.append(entry)
            elif med.saleable_stock <= med.minimum_stock_level:
                low_stock_items.append(entry)

        up_end = today + timedelta(days=settings_obj.upcoming_expiry_days)
        near_expiry_stock_units = (
            MedicineBatch.objects.filter(
                expiry_date__gte=today,
                expiry_date__lte=up_end,
                available_quantity__gt=0,
            ).aggregate(total=Coalesce(Sum("available_quantity"), Value(0)))["total"]
        )

        active_batches = MedicineBatch.objects.select_related("medicine", "medicine__category").filter(
            available_quantity__gt=0
        )
        batch_serializer = MedicineBatchSerializer(
            active_batches, many=True, context={"settings_obj": settings_obj}
        )

        return Response(
            {
                "summary": {
                    "total_medicines": medicines_qs.count(),
                    "total_saleable_units": total_saleable_units,
                    "near_expiry_units": near_expiry_stock_units,
                    "total_expired_units": total_expired_units,
                    "low_stock_count": len(low_stock_items),
                    "out_of_stock_count": len(out_of_stock_items),
                },
                "low_stock_medicines": low_stock_items,
                "out_of_stock_medicines": out_of_stock_items,
                "batches": batch_serializer.data,
            },
            status=status.HTTP_200_OK,
        )
