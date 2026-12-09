"""Seed realistic sample medicines, multi-tier batches, transactions, and alerts."""
from datetime import timedelta
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from alerts.models import Notification, SystemSettings
from alerts.services import sync_alerts_and_notifications
from inventory.models import MedicineBatch
from inventory.services import adjust_batch_stock, create_medicine_batch
from medicines.models import Medicine, MedicineCategory


class Command(BaseCommand):
    help = "Populate initial sample pharmacy catalog, batches, stock movements, and expiry alerts."

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Seed missing sample items even if some medicines already exist.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        SystemSettings.get_solo()

        if not options["force"] and (Medicine.objects.exists() or MedicineBatch.objects.exists()):
            self.stdout.write(
                self.style.SUCCESS("Inventory data already exists. Skipping demo seed.")
            )
            return

        today = timezone.localdate()

        cat_antibiotics, _ = MedicineCategory.objects.get_or_create(
            name="Antibiotics",
            defaults={"description": "Prescription antibacterial medications"},
        )
        cat_analgesics, _ = MedicineCategory.objects.get_or_create(
            name="Analgesics",
            defaults={"description": "Pain relief and antipyretic formulations"},
        )
        cat_antidiabetics, _ = MedicineCategory.objects.get_or_create(
            name="Antidiabetics",
            defaults={"description": "Blood glucose management medications"},
        )

        med_amox, _ = Medicine.objects.get_or_create(
            name="Amoxicillin 500mg",
            brand="Cipla",
            unit_type="Capsule",
            defaults={
                "generic_name": "Amoxicillin",
                "category": cat_antibiotics,
                "description": "Broad-spectrum penicillin antibiotic capsules.",
                "minimum_stock_level": 20,
                "barcode": "AMX500",
            },
        )
        med_para, _ = Medicine.objects.get_or_create(
            name="Paracetamol 650mg",
            brand="GSK",
            unit_type="Strip",
            defaults={
                "generic_name": "Acetaminophen",
                "category": cat_analgesics,
                "description": "Fever and mild-to-moderate pain relief tablets.",
                "minimum_stock_level": 30,
                "barcode": "PCM650",
            },
        )
        med_ibu, _ = Medicine.objects.get_or_create(
            name="Ibuprofen 400mg",
            brand="Abbott",
            unit_type="Tablet",
            defaults={
                "generic_name": "Ibuprofen",
                "category": cat_analgesics,
                "description": "Anti-inflammatory analgesic tablets.",
                "minimum_stock_level": 60,
                "barcode": "IBU400",
            },
        )
        med_met, _ = Medicine.objects.get_or_create(
            name="Metformin 500mg",
            brand="USV",
            unit_type="Tablet",
            defaults={
                "generic_name": "Metformin Hydrochloride",
                "category": cat_antidiabetics,
                "description": "First-line oral antihyperglycemic medication.",
                "minimum_stock_level": 25,
                "barcode": "MET500",
            },
        )
        Medicine.objects.get_or_create(
            name="Azithromycin 250mg",
            brand="Pfizer",
            unit_type="Strip",
            defaults={
                "generic_name": "Azithromycin",
                "category": cat_antibiotics,
                "description": "Macrolide antibiotic (out-of-stock sample for reorder alerts).",
                "minimum_stock_level": 15,
                "barcode": "AZI250",
            },
        )

        sample_batches = [
            {
                "medicine": med_amox,
                "batch_number": "AMX-NORM-01",
                "manufacturing_date": today - timedelta(days=60),
                "expiry_date": today + timedelta(days=185),
                "purchase_date": today - timedelta(days=45),
                "purchase_price": Decimal("40.00"),
                "selling_price": Decimal("65.00"),
                "initial_quantity": 50,
                "supplier_name": "MedLine Pharma Distributors",
                "notes": "Primary shelf stock",
            },
            {
                "medicine": med_para,
                "batch_number": "PCM-UP-01",
                "manufacturing_date": today - timedelta(days=150),
                "expiry_date": today + timedelta(days=60),
                "purchase_date": today - timedelta(days=120),
                "purchase_price": Decimal("22.00"),
                "selling_price": Decimal("35.00"),
                "initial_quantity": 40,
                "supplier_name": "Apex Medical Supply",
                "notes": "Upcoming 90-day expiry watch",
            },
            {
                "medicine": med_met,
                "batch_number": "MET-WARN-01",
                "manufacturing_date": today - timedelta(days=200),
                "expiry_date": today + timedelta(days=20),
                "purchase_date": today - timedelta(days=180),
                "purchase_price": Decimal("28.00"),
                "selling_price": Decimal("45.00"),
                "initial_quantity": 18,
                "supplier_name": "MedLine Pharma Distributors",
                "notes": "Warning 30-day expiry & low-stock item",
            },
            {
                "medicine": med_amox,
                "batch_number": "AMX-CRIT-02",
                "manufacturing_date": today - timedelta(days=300),
                "expiry_date": today + timedelta(days=2),
                "purchase_date": today - timedelta(days=270),
                "purchase_price": Decimal("38.00"),
                "selling_price": Decimal("60.00"),
                "initial_quantity": 10,
                "supplier_name": "MedLine Pharma Distributors",
                "notes": "Critical 7-day priority FEFO dispense",
            },
            {
                "medicine": med_ibu,
                "batch_number": "IBU-2026-W01",
                "manufacturing_date": today - timedelta(days=180),
                "expiry_date": today,
                "purchase_date": today - timedelta(days=30),
                "purchase_price": Decimal("18.50"),
                "selling_price": Decimal("30.00"),
                "initial_quantity": 40,
                "supplier_name": "MedLine Pharma Distributors",
                "notes": "Expiring today alert sample",
            },
            {
                "medicine": med_amox,
                "batch_number": "AMX-EXP-03",
                "manufacturing_date": today - timedelta(days=400),
                "expiry_date": today - timedelta(days=2),
                "purchase_date": today - timedelta(days=350),
                "purchase_price": Decimal("35.00"),
                "selling_price": Decimal("55.00"),
                "initial_quantity": 12,
                "supplier_name": "Apex Medical Supply",
                "notes": "Expired batch isolated for disposal",
            },
        ]

        created_batches = {}
        for payload in sample_batches:
            existing = MedicineBatch.objects.filter(
                medicine=payload["medicine"],
                batch_number=payload["batch_number"],
            ).first()
            if existing:
                created_batches[payload["batch_number"]] = existing
                continue
            created_batches[payload["batch_number"]] = create_medicine_batch(validated_data=payload)

        # Record a sample counter sale on the normal batch if still untouched
        norm_batch = created_batches.get("AMX-NORM-01")
        if norm_batch and norm_batch.available_quantity == 50:
            adjust_batch_stock(
                batch_id=norm_batch.id,
                transaction_type="SALE_OUT",
                quantity=5,
                reason="Counter prescription dispense",
                reference_note="Initial demo sale transaction",
            )

        sync_alerts_and_notifications(send_emails=False)
        self.stdout.write(
            self.style.SUCCESS(
                "Sample pharmacy data seeded successfully "
                f"(medicines={Medicine.objects.count()}, batches={MedicineBatch.objects.count()}, "
                f"notifications={Notification.objects.count()})."
            )
        )
