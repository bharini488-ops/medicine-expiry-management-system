"""Serializers for medicine categories and catalog medicines."""
from django.utils import timezone
from rest_framework import serializers

from .models import Medicine, MedicineCategory


class MedicineCategorySerializer(serializers.ModelSerializer):
    """Serializer for MedicineCategory with live medicine and saleable stock totals."""

    medicine_count = serializers.IntegerField(read_only=True, default=0)
    total_saleable_stock = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = MedicineCategory
        fields = [
            "id",
            "name",
            "description",
            "is_active",
            "medicine_count",
            "total_saleable_stock",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Category name cannot be blank.")
        qs = MedicineCategory.objects.filter(name__iexact=cleaned)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A category with this name already exists.")
        return cleaned


class MedicineSerializer(serializers.ModelSerializer):
    """Serializer for Medicine catalog with real-time saleable and expired stock summary."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    saleable_stock = serializers.SerializerMethodField()
    expired_stock = serializers.SerializerMethodField()
    total_batches = serializers.SerializerMethodField()
    active_batches = serializers.SerializerMethodField()
    earliest_expiry_date = serializers.SerializerMethodField()
    stock_status = serializers.SerializerMethodField()

    class Meta:
        model = Medicine
        fields = [
            "id",
            "name",
            "generic_name",
            "brand",
            "category",
            "category_name",
            "description",
            "unit_type",
            "minimum_stock_level",
            "barcode",
            "saleable_stock",
            "expired_stock",
            "total_batches",
            "active_batches",
            "earliest_expiry_date",
            "stock_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_barcode(self, value):
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        qs = Medicine.objects.filter(barcode__iexact=cleaned)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Another medicine already uses this barcode.")
        return cleaned

    def validate(self, attrs):
        name = attrs.get("name", getattr(self.instance, "name", "")).strip()
        brand = attrs.get("brand", getattr(self.instance, "brand", "")).strip()
        unit_type = attrs.get("unit_type", getattr(self.instance, "unit_type", "Tablet"))
        if not name:
            raise serializers.ValidationError({"name": "Medicine name is required."})
        if not brand:
            raise serializers.ValidationError({"brand": "Brand / Manufacturer is required."})

        qs = Medicine.objects.filter(name__iexact=name, brand__iexact=brand, unit_type=unit_type)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "A medicine with the same name, brand, and unit type already exists."
            )
        return attrs

    def _get_batches_cache(self, obj):
        if hasattr(obj, "prefetched_batches"):
            return obj.prefetched_batches
        return list(obj.batches.all())

    def get_saleable_stock(self, obj) -> int:
        today = timezone.localdate()
        return sum(
            b.available_quantity
            for b in self._get_batches_cache(obj)
            if b.expiry_date >= today and b.available_quantity > 0
        )

    def get_expired_stock(self, obj) -> int:
        today = timezone.localdate()
        return sum(
            b.available_quantity
            for b in self._get_batches_cache(obj)
            if b.expiry_date < today and b.available_quantity > 0
        )

    def get_total_batches(self, obj) -> int:
        return len(self._get_batches_cache(obj))

    def get_active_batches(self, obj) -> int:
        today = timezone.localdate()
        return sum(
            1
            for b in self._get_batches_cache(obj)
            if b.expiry_date >= today and b.available_quantity > 0
        )

    def get_earliest_expiry_date(self, obj):
        today = timezone.localdate()
        valid_dates = [
            b.expiry_date
            for b in self._get_batches_cache(obj)
            if b.expiry_date >= today and b.available_quantity > 0
        ]
        if valid_dates:
            return min(valid_dates).isoformat()
        return None

    def get_stock_status(self, obj) -> str:
        qty = self.get_saleable_stock(obj)
        if qty == 0:
            return "OUT_OF_STOCK"
        if qty <= obj.minimum_stock_level:
            return "LOW_STOCK"
        return "NORMAL"
