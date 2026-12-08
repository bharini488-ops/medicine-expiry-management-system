"""Tests for automatic expiry alerts, deduplication, dashboard APIs, and PDF/Excel reports."""
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from alerts.models import Notification, SystemSettings
from inventory.services import adjust_batch_stock, create_medicine_batch
from medicines.models import Medicine, MedicineCategory

User = get_user_model()


class ExpiryAlertAndReportTests(APITestCase):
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
        self.cat = MedicineCategory.objects.create(name="Analgesics")
        today = timezone.localdate()

        self.med_risk = Medicine.objects.create(
            name="Paracetamol 650",
            generic_name="Acetaminophen",
            brand="GSK",
            category=self.cat,
            unit_type="Strip",
            minimum_stock_level=50,
        )
        self.med_zero = Medicine.objects.create(
            name="Insulin Glargine",
            generic_name="Insulin",
            brand="Sanofi",
            category=self.cat,
            unit_type="Vial",
            minimum_stock_level=5,
        )

        # Create 5 batches covering all 5 expiry tiers
        self.b_normal = create_medicine_batch(
            validated_data={
                "medicine": self.med_risk,
                "batch_number": "NORM-120",
                "manufacturing_date": today - timedelta(days=30),
                "expiry_date": today + timedelta(days=120),
                "purchase_date": today - timedelta(days=20),
                "purchase_price": Decimal("20.00"),
                "selling_price": Decimal("32.00"),
                "initial_quantity": 20,
            }
        )
        self.b_upcoming = create_medicine_batch(
            validated_data={
                "medicine": self.med_risk,
                "batch_number": "UP-60",
                "manufacturing_date": today - timedelta(days=100),
                "expiry_date": today + timedelta(days=60),
                "purchase_date": today - timedelta(days=90),
                "purchase_price": Decimal("20.00"),
                "selling_price": Decimal("32.00"),
                "initial_quantity": 10,
            }
        )
        self.b_warning = create_medicine_batch(
            validated_data={
                "medicine": self.med_risk,
                "batch_number": "WARN-20",
                "manufacturing_date": today - timedelta(days=120),
                "expiry_date": today + timedelta(days=20),
                "purchase_date": today - timedelta(days=100),
                "purchase_price": Decimal("20.00"),
                "selling_price": Decimal("32.00"),
                "initial_quantity": 8,
            }
        )
        self.b_critical = create_medicine_batch(
            validated_data={
                "medicine": self.med_risk,
                "batch_number": "CRIT-03",
                "manufacturing_date": today - timedelta(days=200),
                "expiry_date": today + timedelta(days=3),
                "purchase_date": today - timedelta(days=150),
                "purchase_price": Decimal("20.00"),
                "selling_price": Decimal("32.00"),
                "initial_quantity": 5,
            }
        )
        self.b_expired = create_medicine_batch(
            validated_data={
                "medicine": self.med_risk,
                "batch_number": "EXP-02",
                "manufacturing_date": today - timedelta(days=300),
                "expiry_date": today - timedelta(days=2),
                "purchase_date": today - timedelta(days=250),
                "purchase_price": Decimal("20.00"),
                "selling_price": Decimal("32.00"),
                "initial_quantity": 12,
            }
        )

    def test_expiry_buckets_and_no_duplicate_notifications_on_dashboard_reload(self):
        dash1 = self.client.get(reverse("dashboard-overview"))
        self.assertEqual(dash1.status_code, status.HTTP_200_OK)
        cards = dash1.data["summary_cards"]
        self.assertEqual(cards["total_medicines"], 2)
        # Saleable = 20 + 10 + 8 + 5 = 43 (excludes expired 12)
        self.assertEqual(cards["total_stock_quantity"], 43)
        self.assertEqual(cards["expired_stock_quantity"], 12)
        self.assertEqual(cards["critical_expiry_medicines"], 1)
        self.assertEqual(cards["expired_medicines"], 1)
        self.assertEqual(cards["out_of_stock_medicines"], 1)
        self.assertEqual(cards["low_stock_medicines"], 1)

        initial_notif_count = Notification.objects.count()
        # 4 batch alerts (UPCOMING, WARNING, CRITICAL, EXPIRED) + 2 stock alerts (LOW_STOCK, OUT_OF_STOCK)
        self.assertEqual(initial_notif_count, 6)

        # Reloading dashboard & running scheduled command repeatedly must not create duplicates
        self.client.get(reverse("dashboard-overview"))
        call_command("check_expiry_alerts", stdout=StringIO())
        self.assertEqual(Notification.objects.count(), initial_notif_count)

        # Configurable thresholds update
        settings_resp = self.client.put(
            reverse("system-settings"),
            {"upcoming_expiry_days": 150, "warning_expiry_days": 45, "critical_expiry_days": 10},
            format="json",
        )
        self.assertEqual(settings_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(SystemSettings.get_solo().upcoming_expiry_days, 150)

    def test_mark_notifications_read_and_report_exports(self):
        self.client.get(reverse("dashboard-overview"))
        notif_resp = self.client.get(reverse("notifications-list"))
        self.assertEqual(notif_resp.status_code, status.HTTP_200_OK)
        self.assertGreater(notif_resp.data["unread_count"], 0)

        first_id = notif_resp.data["results"][0]["id"]
        mark_one = self.client.post(reverse("notifications-mark-read", args=[first_id]), {"is_read": True}, format="json")
        self.assertEqual(mark_one.status_code, status.HTTP_200_OK)
        self.assertTrue(mark_one.data["is_read"])

        mark_all = self.client.post(reverse("notifications-mark-all"))
        self.assertEqual(mark_all.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_all.data["unread_count"], 0)

        # Verify all 7 report types + PDF + XLSX exports
        for rtype in [
            "inventory",
            "available_stock",
            "upcoming_expiry",
            "critical_expiry",
            "expired",
            "low_stock",
            "stock_history",
        ]:
            res = self.client.get(reverse("reports-generate"), {"type": rtype})
            self.assertEqual(res.status_code, status.HTTP_200_OK, msg=rtype)
            self.assertIn("rows", res.data)

        pdf_res = self.client.get(reverse("reports-generate"), {"type": "upcoming_expiry", "export": "pdf"})
        self.assertEqual(pdf_res.status_code, status.HTTP_200_OK)
        self.assertEqual(pdf_res["Content-Type"], "application/pdf")
        self.assertTrue(pdf_res.content.startswith(b"%PDF"))

        xlsx_res = self.client.get(reverse("reports-generate"), {"type": "inventory", "export": "xlsx"})
        self.assertEqual(xlsx_res.status_code, status.HTTP_200_OK)
        self.assertTrue(xlsx_res.content.startswith(b"PK"))

    def test_today_expiring_batch_included_in_dashboard_critical_alerts(self):
        today = timezone.localdate()
        create_medicine_batch(
            validated_data={
                "medicine": self.med_zero,
                "batch_number": "TODAY-00",
                "manufacturing_date": today - timedelta(days=180),
                "expiry_date": today,
                "purchase_date": today - timedelta(days=120),
                "purchase_price": Decimal("50.00"),
                "selling_price": Decimal("85.00"),
                "initial_quantity": 4,
            }
        )
        dash = self.client.get(reverse("dashboard-overview"))
        self.assertEqual(dash.status_code, status.HTTP_200_OK)
        today_items = [
            b for b in dash.data["alerts"]["expiring_7_days"] if b["remaining_days"] == 0
        ]
        self.assertEqual(len(today_items), 1)
        self.assertEqual(today_items[0]["batch_number"], "TODAY-00")
        self.assertEqual(today_items[0]["medicine_id"], self.med_zero.id)
        self.assertEqual(today_items[0]["expiry_status"], "CRITICAL")
