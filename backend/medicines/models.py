"""Medicine catalog and category models."""
from django.db import models


class MedicineCategory(models.Model):
    """Therapeutic or organizational category for pharmacy medicines."""

    name = models.CharField(max_length=120, unique=True, db_index=True)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "Medicine Category"
        verbose_name_plural = "Medicine Categories"

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return self.name


class Medicine(models.Model):
    """Master medicine catalog item; stock is tracked per MedicineBatch."""

    UNIT_TYPE_CHOICES = [
        ("Tablet", "Tablet"),
        ("Capsule", "Capsule"),
        ("Syrup", "Syrup"),
        ("Bottle", "Bottle"),
        ("Injection", "Injection"),
        ("Ointment", "Ointment"),
        ("Drops", "Drops"),
        ("Inhaler", "Inhaler"),
        ("Strip", "Strip"),
        ("Box", "Box"),
        ("Sachet", "Sachet"),
        ("Vial", "Vial"),
        ("Tube", "Tube"),
        ("Powder", "Powder"),
        ("Other", "Other"),
    ]

    name = models.CharField(max_length=200, db_index=True)
    generic_name = models.CharField(max_length=200, db_index=True)
    brand = models.CharField(max_length=150, db_index=True)
    category = models.ForeignKey(
        MedicineCategory,
        on_delete=models.PROTECT,
        related_name="medicines",
    )
    description = models.TextField(blank=True)
    unit_type = models.CharField(max_length=40, choices=UNIT_TYPE_CHOICES, default="Tablet")
    minimum_stock_level = models.PositiveIntegerField(default=10)
    barcode = models.CharField(max_length=100, unique=True, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["name", "brand", "unit_type"],
                name="uniq_medicine_name_brand_unit",
            )
        ]
        indexes = [
            models.Index(fields=["name", "generic_name"], name="idx_med_name_generic"),
            models.Index(fields=["category", "name"], name="idx_med_cat_name"),
        ]

    def clean(self):
        self.name = (self.name or "").strip()
        self.generic_name = (self.generic_name or "").strip()
        self.brand = (self.brand or "").strip()
        if self.barcode is not None:
            cleaned = self.barcode.strip()
            self.barcode = cleaned if cleaned else None

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.name} ({self.brand})"
