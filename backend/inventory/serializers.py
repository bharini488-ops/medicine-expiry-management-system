"""Serializers for MedicineBatch and StockTransaction."""
from rest_framework import serializers

from alerts.models import SystemSettings
from .models import MedicineBatch, StockTransaction


class MedicineBatchSerializer(serializers.ModelSerializer):
    """Serializer for batch details with dynamic expiry calculation."""

    medicine_name = serializers.CharField(source="medicine.name", read_only=True)
    generic_name = serializers.CharField(source="medicine.generic_name", read_only=True)
    brand = serializers.CharField(source="medicine.brand", read_only=True)
    unit_type = serializers.CharField(source="medicine.unit_type", read_only=True)
    category_name = serializers.CharField(source="medicine.category.name", read_only=True)
    remaining_days = serializers.SerializerMethodField()
    expiry_status = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()

    class Meta:
        model = MedicineBatch
        fields = [
            "id",
            "medicine",
            "medicine_name",
            "generic_name",
            "brand",
            "unit_type",
            "category_name",
            "batch_number",
            "manufacturing_date",
            "expiry_date",
            "purchase_date",
            "purchase_price",
            "selling_price",
            "initial_quantity",
            "available_quantity",
            "supplier_name",
            "notes",
            "remaining_days",
            "expiry_status",
            "is_expired",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "available_quantity", "created_at", "updated_at"]

    def _get_settings(self):
        settings_obj = self.context.get("settings_obj")
        if settings_obj is None:
            settings_obj = SystemSettings.get_solo()
            self.context["settings_obj"] = settings_obj
        return settings_obj

    def validate_batch_number(self, value: str) -> str:
        cleaned = value.strip().upper()
        if not cleaned:
            raise serializers.ValidationError("Batch number is required.")
        return cleaned

    def validate_initial_quantity(self, value: int) -> int:
        if value <= 0:
            raise serializers.ValidationError("Initial quantity must be greater than zero.")
        return value

    def validate(self, attrs):
        medicine = attrs.get("medicine", getattr(self.instance, "medicine", None))
        batch_number = attrs.get("batch_number", getattr(self.instance, "batch_number", "")).strip().upper()
        mfg = attrs.get("manufacturing_date", getattr(self.instance, "manufacturing_date", None))
        exp = attrs.get("expiry_date", getattr(self.instance, "expiry_date", None))
        pur = attrs.get("purchase_date", getattr(self.instance, "purchase_date", None))
        purchase_price = attrs.get("purchase_price", getattr(self.instance, "purchase_price", 0))
        selling_price = attrs.get("selling_price", getattr(self.instance, "selling_price", 0))

        if mfg and exp and exp <= mfg:
            raise serializers.ValidationError({"expiry_date": "Expiry date must be after manufacturing date."})
        if mfg and pur and pur < mfg:
            raise serializers.ValidationError({"purchase_date": "Purchase date cannot precede manufacturing date."})
        if purchase_price < 0:
            raise serializers.ValidationError({"purchase_price": "Purchase price cannot be negative."})
        if selling_price < 0:
            raise serializers.ValidationError({"selling_price": "Selling price cannot be negative."})

        if medicine and batch_number:
            qs = MedicineBatch.objects.filter(medicine=medicine, batch_number__iexact=batch_number)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError(
                    {"batch_number": f"Batch '{batch_number}' already exists for this medicine."}
                )

        if self.instance and "initial_quantity" in attrs:
            # Prevent rewriting historical initial_quantity below sold/disposed or arbitrary drift
            attrs.pop("initial_quantity", None)
        return attrs

    def get_remaining_days(self, obj) -> int:
        return obj.get_remaining_days()

    def get_expiry_status(self, obj) -> str:
        return obj.get_expiry_status(settings_obj=self._get_settings())

    def get_is_expired(self, obj) -> bool:
        return obj.get_remaining_days() < 0


class StockAdjustmentSerializer(serializers.Serializer):
    """Input validation serializer for stock-in, sale-out, adjustments, and disposal."""

    transaction_type = serializers.ChoiceField(choices=StockTransaction.TRANSACTION_TYPES)
    quantity = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(max_length=255)
    reference_note = serializers.CharField(required=False, allow_blank=True, default="")


class StockTransactionSerializer(serializers.ModelSerializer):
    """Serializer for immutable stock movement history."""

    medicine_name = serializers.CharField(source="medicine.name", read_only=True)
    unit_type = serializers.CharField(source="medicine.unit_type", read_only=True)
    batch_number = serializers.CharField(source="batch.batch_number", read_only=True)
    expiry_date = serializers.DateField(source="batch.expiry_date", read_only=True)
    transaction_type_display = serializers.CharField(source="get_transaction_type_display", read_only=True)

    class Meta:
        model = StockTransaction
        fields = [
            "id",
            "medicine",
            "medicine_name",
            "unit_type",
            "batch",
            "batch_number",
            "expiry_date",
            "transaction_type",
            "transaction_type_display",
            "quantity_change",
            "previous_quantity",
            "new_quantity",
            "reason",
            "reference_note",
            "created_at",
        ]
