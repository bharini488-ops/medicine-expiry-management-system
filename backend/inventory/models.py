"""Batch-level inventory and stock movement ledger models."""
from decimal import Decimal
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone


def calculate_expiry_status(remaining_days: int, settings_obj=None) -> str:
    """Compute canonical expiry status from remaining days and alert thresholds."""
    if settings_obj is None:
        upcoming_days, warning_days, critical_days = 90, 30, 7
    else:
        upcoming_days = settings_obj.upcoming_expiry_days
        warning_days = settings_obj.warning_expiry_days
        critical_days = settings_obj.critical_expiry_days

    if remaining_days < 0:
        return "EXPIRED"
    if remaining_days <= critical_days:
        return "CRITICAL"
    if remaining_days <= warning_days:
        return "WARNING"
    if remaining_days <= upcoming_days:
        return "UPCOMING"
    return "NORMAL"


class MedicineBatch(models.Model):
    """Individual batch of a medicine with distinct manufacturing and expiry dates."""

    medicine = models.ForeignKey(
        "medicines.Medicine",
        on_delete=models.CASCADE,
        related_name="batches",
    )
    batch_number = models.CharField(max_length=100, db_index=True)
    manufacturing_date = models.DateField()
    expiry_date = models.DateField(db_index=True)
    purchase_date = models.DateField()
    purchase_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    selling_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    initial_quantity = models.PositiveIntegerField()
    available_quantity = models.PositiveIntegerField(db_index=True)
    supplier_name = models.CharField(max_length=150, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["expiry_date", "id"]
        verbose_name = "Medicine Batch"
        verbose_name_plural = "Medicine Batches"
        constraints = [
            models.UniqueConstraint(
                fields=["medicine", "batch_number"],
                name="uniq_medicine_batch_number",
            )
        ]
        indexes = [
            models.Index(fields=["expiry_date", "available_quantity"], name="idx_batch_exp_qty"),
        ]

    def clean(self):
        self.batch_number = (self.batch_number or "").strip().upper()
        self.supplier_name = (self.supplier_name or "").strip()
        if self.manufacturing_date and self.expiry_date and self.expiry_date <= self.manufacturing_date:
            raise ValidationError({"expiry_date": "Expiry date must be after the manufacturing date."})
        if self.manufacturing_date and self.purchase_date and self.purchase_date < self.manufacturing_date:
            raise ValidationError({"purchase_date": "Purchase date cannot be earlier than manufacturing date."})

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def get_remaining_days(self, today=None) -> int:
        ref_date = today or timezone.localdate()
        return (self.expiry_date - ref_date).days

    def get_expiry_status(self, settings_obj=None, today=None) -> str:
        return calculate_expiry_status(self.get_remaining_days(today=today), settings_obj=settings_obj)

    @property
    def is_expired(self) -> bool:
        return self.get_remaining_days() < 0

    def __str__(self) -> str:
        return f"{self.medicine.name} - Batch {self.batch_number}"


class StockTransaction(models.Model):
    """Immutable audit log of all stock additions, sales, and adjustments."""

    TRANSACTION_TYPES = [
        ("STOCK_IN", "Stock In"),
        ("SALE_OUT", "Sale / Dispense Out"),
        ("ADJUSTMENT_ADD", "Stock Adjustment (+)"),
        ("ADJUSTMENT_SUB", "Stock Adjustment (-)"),
        ("EXPIRED_DISPOSAL", "Expired Stock Disposal"),
        ("RETURN", "Supplier Return"),
    ]

    medicine = models.ForeignKey(
        "medicines.Medicine",
        on_delete=models.CASCADE,
        related_name="stock_transactions",
    )
    batch = models.ForeignKey(
        MedicineBatch,
        on_delete=models.CASCADE,
        related_name="transactions",
    )
    transaction_type = models.CharField(max_length=30, choices=TRANSACTION_TYPES, db_index=True)
    quantity_change = models.IntegerField()
    previous_quantity = models.PositiveIntegerField()
    new_quantity = models.PositiveIntegerField()
    reason = models.CharField(max_length=255)
    reference_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["medicine", "created_at"], name="idx_tx_med_created"),
            models.Index(fields=["transaction_type", "created_at"], name="idx_tx_type_created"),
        ]

    def __str__(self) -> str:
        return f"{self.transaction_type} ({self.quantity_change:+d}) - {self.batch.batch_number}"
