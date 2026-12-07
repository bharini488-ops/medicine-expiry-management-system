"""Views for Medicine Categories and Master Medicine Catalog."""
from django.db.models import Count, F, IntegerField, Prefetch, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from accounts.permissions import IsPharmacyOwner
from inventory.models import MedicineBatch
from .models import Medicine, MedicineCategory
from .serializers import MedicineCategorySerializer, MedicineSerializer


class StandardPagination(PageNumberPagination):
    page_size = 15
    page_size_query_param = "page_size"
    max_page_size = 100


class MedicineCategoryViewSet(viewsets.ModelViewSet):
    """CRUD API for medicine categories."""

    permission_classes = [IsPharmacyOwner]
    serializer_class = MedicineCategorySerializer
    pagination_class = None

    def get_queryset(self):
        today = timezone.localdate()
        qs = MedicineCategory.objects.annotate(
            medicine_count=Count("medicines", distinct=True),
            total_saleable_stock=Coalesce(
                Sum(
                    "medicines__batches__available_quantity",
                    filter=Q(
                        medicines__batches__expiry_date__gte=today,
                        medicines__batches__available_quantity__gt=0,
                    ),
                ),
                Value(0),
                output_field=IntegerField(),
            ),
        ).order_by("name")

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(description__icontains=search))
        return qs

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.medicines.exists():
            return Response(
                {
                    "error": "Category in use",
                    "detail": (
                        f"Cannot delete category '{instance.name}' because "
                        f"{instance.medicines.count()} medicine(s) are assigned to it."
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


class MedicineViewSet(viewsets.ModelViewSet):
    """CRUD API for master medicines with search, filtering, sorting, and pagination."""

    permission_classes = [IsPharmacyOwner]
    serializer_class = MedicineSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        today = timezone.localdate()
        qs = (
            Medicine.objects.select_related("category")
            .prefetch_related(
                Prefetch(
                    "batches",
                    queryset=MedicineBatch.objects.order_by("expiry_date", "id"),
                    to_attr="prefetched_batches",
                )
            )
            .annotate(
                annotated_saleable_stock=Coalesce(
                    Sum(
                        "batches__available_quantity",
                        filter=Q(batches__expiry_date__gte=today, batches__available_quantity__gt=0),
                    ),
                    Value(0),
                    output_field=IntegerField(),
                )
            )
        )

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(generic_name__icontains=search)
                | Q(brand__icontains=search)
                | Q(barcode__icontains=search)
                | Q(category__name__icontains=search)
            )

        category_id = self.request.query_params.get("category")
        if category_id:
            qs = qs.filter(category_id=category_id)

        unit_type = (self.request.query_params.get("unit_type") or "").strip()
        if unit_type:
            qs = qs.filter(unit_type=unit_type)

        stock_status = (self.request.query_params.get("stock_status") or "").strip().upper()
        if stock_status == "OUT_OF_STOCK":
            qs = qs.filter(annotated_saleable_stock=0)
        elif stock_status == "LOW_STOCK":
            qs = qs.filter(
                annotated_saleable_stock__gt=0,
                annotated_saleable_stock__lte=F("minimum_stock_level"),
            )
        elif stock_status == "NORMAL":
            qs = qs.filter(annotated_saleable_stock__gt=F("minimum_stock_level"))

        ordering = (self.request.query_params.get("ordering") or "name").strip()
        allowed_ordering = {
            "name": "name",
            "-name": "-name",
            "generic_name": "generic_name",
            "-generic_name": "-generic_name",
            "brand": "brand",
            "-brand": "-brand",
            "created_at": "created_at",
            "-created_at": "-created_at",
            "minimum_stock_level": "minimum_stock_level",
            "-minimum_stock_level": "-minimum_stock_level",
            "saleable_stock": "annotated_saleable_stock",
            "-saleable_stock": "-annotated_saleable_stock",
        }
        return qs.order_by(allowed_ordering.get(ordering, "name"), "id")

    def list(self, request, *args, **kwargs):
        if request.query_params.get("all") == "true":
            serializer = self.get_serializer(self.get_queryset(), many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)
