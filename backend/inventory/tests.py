"""Tests for medicine CRUD, multi-batch expiry tracking, and stock adjustments."""
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from django.contrib.auth import get_user_model
from inventory.models import MedicineBatch, StockTransaction
from medicines.models import Medicine, MedicineCategory

User = get_user_model()


class InventoryBatchTests(APITestCase):
    def setUp(self):
        call_command(
            "create_owner",
            username="owner",
            email="owner@test.local",
            password="OwnerPassword!2026",
            full_name="Test Owner",
            pharmacy_name="Test Pharmacy",
            stdout=StringIO(),
        )
        self.owner = User.objects.get(username="owner")
        self.client.force_authenticate(user=self.owner)
        self.cat = MedicineCategory.objects.create(name="Antibiotics", description="Antibacterial")

    def test_medicine_and_multiple_batches_with_expired_exclusion(self):
        med_resp = self.client.post(
            reverse("medicine-list"),
            {
                "name": "Amoxicillin 500mg",
                "generic_name": "Amoxicillin",
                "brand": "Cipla",
                "category": self.cat.id,
                "description": "Broad-spectrum antibiotic",
                "unit_type": "Capsule",
                "minimum_stock_level": 20,
                "barcode": "MED-AMOX-500",
            },
            format="json",
        )
        self.assertEqual(med_resp.status_code, status.HTTP_201_CREATED)
        med_id = med_resp.data["id"]

        today = timezone.localdate()

        # Batch 1: Expired 5 days ago (qty 15)
        b1 = self.client.post(
            reverse("medicine-batch-list"),
            {
                "medicine": med_id,
                "batch_number": "AMX-EXP-01",
                "manufacturing_date": (today - timedelta(days=400)).isoformat(),
                "expiry_date": (today - timedelta(days=5)).isoformat(),
                "purchase_date": (today - timedelta(days=350)).isoformat(),
                "purchase_price": "45.00",
                "selling_price": "75.00",
                "initial_quantity": 15,
                "supplier_name": "MedLine Distributors",
            },
            format="json",
        )
        self.assertEqual(b1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b1.data["expiry_status"], "EXPIRED")

        # Batch 2: Normal 180 days (qty 40)
        b2 = self.client.post(
            reverse("medicine-batch-list"),
            {
                "medicine": med_id,
                "batch_number": "AMX-NEW-02",
                "manufacturing_date": (today - timedelta(days=30)).isoformat(),
                "expiry_date": (today + timedelta(days=180)).isoformat(),
                "purchase_date": (today - timedelta(days=10)).isoformat(),
                "purchase_price": "48.00",
                "selling_price": "78.00",
                "initial_quantity": 40,
                "supplier_name": "MedLine Distributors",
            },
            format="json",
        )
        self.assertEqual(b2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b2.data["expiry_status"], "NORMAL")

        # Duplicate batch number for same medicine is blocked
        dup = self.client.post(
            reverse("medicine-batch-list"),
            {
                "medicine": med_id,
                "batch_number": "AMX-NEW-02",
                "manufacturing_date": (today - timedelta(days=20)).isoformat(),
                "expiry_date": (today + timedelta(days=200)).isoformat(),
                "purchase_date": (today - timedelta(days=5)).isoformat(),
                "purchase_price": "48.00",
                "selling_price": "78.00",
                "initial_quantity": 10,
            },
            format="json",
        )
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)

        # Medicine detail excludes expired batch 15 from saleable_stock (only 40 saleable, 15 expired)
        med_detail = self.client.get(reverse("medicine-detail", args=[med_id])).data
        self.assertEqual(med_detail["saleable_stock"], 40)
        self.assertEqual(med_detail["expired_stock"], 15)
        self.assertEqual(med_detail["total_batches"], 2)

        # Cannot sell from expired batch
        sell_expired = self.client.post(
            reverse("medicine-batch-adjust-stock", args=[b1.data["id"]]),
            {"transaction_type": "SALE_OUT", "quantity": 5, "reason": "Counter sale"},
            format="json",
        )
        self.assertEqual(sell_expired.status_code, status.HTTP_400_BAD_REQUEST)

        # Can dispose expired batch
        dispose = self.client.post(
            reverse("medicine-batch-adjust-stock", args=[b1.data["id"]]),
            {"transaction_type": "EXPIRED_DISPOSAL", "quantity": 15, "reason": "Quarantined & disposed"},
            format="json",
        )
        self.assertEqual(dispose.status_code, status.HTTP_200_OK)
        self.assertEqual(dispose.data["batch"]["available_quantity"], 0)
        self.assertEqual(StockTransaction.objects.filter(medicine_id=med_id).count(), 3)

        # Cannot deduct more than available on batch 2
        over_deduct = self.client.post(
            reverse("medicine-batch-adjust-stock", args=[b2.data["id"]]),
            {"transaction_type": "SALE_OUT", "quantity": 999, "reason": "Oversell"},
            format="json",
        )
        self.assertEqual(over_deduct.status_code, status.HTTP_400_BAD_REQUEST)

    def test_seed_demo_data_populates_and_is_idempotent(self):
        from alerts.models import Notification

        MedicineBatch.objects.all().delete()
        Medicine.objects.all().delete()
        MedicineCategory.objects.all().delete()

        out1 = StringIO()
        call_command("seed_demo_data", stdout=out1)
        self.assertIn("seeded successfully", out1.getvalue())
        med_count = Medicine.objects.count()
        batch_count = MedicineBatch.objects.count()
        notif_count = Notification.objects.count()
        self.assertGreaterEqual(med_count, 4)
        self.assertGreaterEqual(batch_count, 6)
        self.assertGreater(notif_count, 0)

        out2 = StringIO()
        call_command("seed_demo_data", stdout=out2)
        self.assertIn("already exists", out2.getvalue())
        self.assertEqual(Medicine.objects.count(), med_count)
        self.assertEqual(MedicineBatch.objects.count(), batch_count)
