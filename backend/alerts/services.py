"""Core automatic expiry evaluation, notification deduplication, and dashboard analytics."""
import logging
from collections import defaultdict
from datetime import date, timedelta
from django.conf import settings
from django.core.mail import get_connection, send_mail
from django.db import transaction
from django.db.models import IntegerField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone

from inventory.models import MedicineBatch, StockTransaction, calculate_expiry_status
from medicines.models import Medicine, MedicineCategory
from .models import Notification, SystemSettings

logger = logging.getLogger(__name__)

EXPIRY_ALERT_MAP = {
    "EXPIRED": ("EXPIRED", "EXPIRED", "Expired Medicine Batch"),
    "CRITICAL": ("CRITICAL_EXPIRY", "CRITICAL", "Critical Expiry Alert"),
    "WARNING": ("WARNING_EXPIRY", "WARNING", "Warning Expiry Alert"),
    "UPCOMING": ("UPCOMING_EXPIRY", "INFO", "Upcoming Expiry Notice"),
}

EXPIRY_ALERT_TYPES = [v[0] for v in EXPIRY_ALERT_MAP.values()]


def _resolve_notification(notif: Notification) -> None:
    """Mark an active notification resolved while freeing its active dedup_key."""
    if notif.is_resolved:
        return
    notif.is_resolved = True
    if ":resolved:" not in notif.dedup_key:
        notif.dedup_key = f"{notif.dedup_key}:resolved:{notif.id}"[:180]
    notif.save(update_fields=["is_resolved", "dedup_key", "updated_at"])


def _send_alert_digest_email(settings_obj: SystemSettings, notifications: list[Notification]) -> int:
    """Send digest email for unsent notifications if SMTP is properly configured."""
    if not (
        settings_obj.enable_email_alerts
        and settings_obj.alert_recipient_email
        and notifications
    ):
        return 0

    lines = [
        "MedVault Rx — Automated Pharmacy Inventory & Expiry Alert Summary",
        f"Generated on: {timezone.localdate().isoformat()}",
        "",
    ]
    for item in notifications:
        lines.append(f"- [{item.severity}] {item.title}: {item.message}")

    subject = f"[MedVault Rx] {len(notifications)} Active Pharmacy Alert(s)"
    body = "\n".join(lines)

    try:
        if settings_obj.smtp_host and settings_obj.smtp_username and settings_obj.smtp_password:
            connection = get_connection(
                backend="django.core.mail.backends.smtp.EmailBackend",
                host=settings_obj.smtp_host,
                port=settings_obj.smtp_port,
                username=settings_obj.smtp_username,
                password=settings_obj.smtp_password,
                use_tls=settings_obj.smtp_use_tls,
                fail_silently=False,
            )
            send_mail(
                subject,
                body,
                settings_obj.smtp_username or settings.DEFAULT_FROM_EMAIL,
                [settings_obj.alert_recipient_email],
                connection=connection,
            )
        elif settings.EMAIL_HOST:
            send_mail(
                subject,
                body,
                settings.DEFAULT_FROM_EMAIL,
                [settings_obj.alert_recipient_email],
                fail_silently=False,
            )
        else:
            # Skip silently if no SMTP server is configured
            return 0
    except Exception as exc:
        logger.warning("Alert email delivery failed: %s", exc)
        return 0

    now = timezone.now()
    Notification.objects.filter(id__in=[n.id for n in notifications]).update(emailed_at=now)
    return len(notifications)


@transaction.atomic
def sync_alerts_and_notifications(send_emails: bool = False) -> dict:
    """
    Evaluate all batches and medicine stock levels against current date and thresholds.
    Creates missing notifications idempotently without duplicating existing alerts.
    """
    settings_obj = SystemSettings.get_solo()
    today = timezone.localdate()

    created_count = 0
    resolved_count = 0

    # 1. Batch-by-batch expiry status sync
    batches = MedicineBatch.objects.select_related("medicine", "medicine__category").all()
    for batch in batches:
        active_batch_notifs = list(
            Notification.objects.filter(
                batch=batch,
                is_resolved=False,
                alert_type__in=EXPIRY_ALERT_TYPES,
            )
        )

        if batch.available_quantity <= 0:
            for notif in active_batch_notifs:
                _resolve_notification(notif)
                resolved_count += 1
            continue

        remaining_days = (batch.expiry_date - today).days
        exp_status = calculate_expiry_status(remaining_days, settings_obj)

        if exp_status == "NORMAL":
            for notif in active_batch_notifs:
                _resolve_notification(notif)
                resolved_count += 1
            continue

        alert_type, severity, title_prefix = EXPIRY_ALERT_MAP[exp_status]
        target_key = f"batch:{batch.id}:{exp_status}:{batch.expiry_date.isoformat()}"

        for notif in active_batch_notifs:
            if notif.dedup_key != target_key:
                _resolve_notification(notif)
                resolved_count += 1

        if remaining_days < 0:
            days_phrase = f"expired {abs(remaining_days)} day(s) ago on {batch.expiry_date.isoformat()}"
        elif remaining_days == 0:
            days_phrase = f"expires today ({batch.expiry_date.isoformat()})"
        else:
            days_phrase = f"expires in {remaining_days} day(s) on {batch.expiry_date.isoformat()}"

        title = f"{title_prefix}: {batch.medicine.name}"
        message = (
            f"Batch {batch.batch_number} of {batch.medicine.name} ({batch.available_quantity} "
            f"{batch.medicine.unit_type}) {days_phrase}."
        )

        notif, created = Notification.objects.get_or_create(
            dedup_key=target_key,
            defaults={
                "alert_type": alert_type,
                "severity": severity,
                "title": title,
                "message": message,
                "medicine": batch.medicine,
                "batch": batch,
            },
        )
        if created:
            created_count += 1
        elif notif.message != message or notif.title != title:
            notif.title = title
            notif.message = message
            notif.save(update_fields=["title", "message", "updated_at"])

    # 2. Medicine low-stock and out-of-stock sync (excluding expired batches)
    medicines_qs = Medicine.objects.annotate(
        saleable_stock=Coalesce(
            Sum(
                "batches__available_quantity",
                filter=Q(batches__expiry_date__gte=today, batches__available_quantity__gt=0),
            ),
            Value(0),
            output_field=IntegerField(),
        )
    )

    for med in medicines_qs:
        active_stock_notifs = list(
            Notification.objects.filter(
                medicine=med,
                batch__isnull=True,
                is_resolved=False,
                alert_type__in=["LOW_STOCK", "OUT_OF_STOCK"],
            )
        )

        if not settings_obj.low_stock_alert_enabled:
            for notif in active_stock_notifs:
                _resolve_notification(notif)
                resolved_count += 1
            continue

        if med.saleable_stock == 0:
            target_type = "OUT_OF_STOCK"
            severity = "CRITICAL"
            title = f"Out of Stock: {med.name}"
            message = (
                f"{med.name} ({med.brand}) has 0 saleable {med.unit_type}(s) remaining "
                f"(minimum level: {med.minimum_stock_level})."
            )
        elif med.saleable_stock <= med.minimum_stock_level:
            target_type = "LOW_STOCK"
            severity = "WARNING"
            title = f"Low Stock Alert: {med.name}"
            message = (
                f"{med.name} ({med.brand}) is down to {med.saleable_stock} saleable "
                f"{med.unit_type}(s), at or below minimum threshold ({med.minimum_stock_level})."
            )
        else:
            for notif in active_stock_notifs:
                _resolve_notification(notif)
                resolved_count += 1
            continue

        target_key = f"stock:{med.id}:{target_type}:active"
        for notif in active_stock_notifs:
            if notif.dedup_key != target_key:
                _resolve_notification(notif)
                resolved_count += 1

        notif, created = Notification.objects.get_or_create(
            dedup_key=target_key,
            defaults={
                "alert_type": target_type,
                "severity": severity,
                "title": title,
                "message": message,
                "medicine": med,
                "batch": None,
            },
        )
        if created:
            created_count += 1
        elif notif.message != message or notif.title != title:
            notif.title = title
            notif.message = message
            notif.save(update_fields=["title", "message", "updated_at"])

    emailed_count = 0
    if send_emails:
        unsent = list(
            Notification.objects.filter(is_resolved=False, emailed_at__isnull=True).order_by("created_at")
        )
        emailed_count = _send_alert_digest_email(settings_obj, unsent)

    return {
        "created": created_count,
        "resolved": resolved_count,
        "emailed": emailed_count,
        "checked_on": today.isoformat(),
    }


def _month_sequence(end_date: date, count: int = 6) -> list[tuple[str, str]]:
    """Return ordered list of (YYYY-MM, Mon YYYY) tuples ending at end_date's month."""
    months = []
    year, month = end_date.year, end_date.month
    for _ in range(count):
        dt = date(year, month, 1)
        months.append((dt.strftime("%Y-%m"), dt.strftime("%b %Y")))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    months.reverse()
    return months


def get_dashboard_payload() -> dict:
    """Compute live MySQL summary cards, Recharts series, and active expiry/stock alerts."""
    settings_obj = SystemSettings.get_solo()
    if settings_obj.auto_refresh_alerts_on_dashboard:
        sync_alerts_and_notifications(send_emails=False)

    today = timezone.localdate()

    # Load active batches with medicine and category in one query
    batches = list(
        MedicineBatch.objects.select_related("medicine", "medicine__category")
        .filter(available_quantity__gt=0)
        .order_by("expiry_date", "id")
    )

    total_stock_quantity = 0
    expired_stock_quantity = 0
    status_counts = {"NORMAL": 0, "UPCOMING": 0, "WARNING": 0, "CRITICAL": 0, "EXPIRED": 0}
    status_qty = {"NORMAL": 0, "UPCOMING": 0, "WARNING": 0, "CRITICAL": 0, "EXPIRED": 0}

    expiring_90_days = []
    expiring_30_days = []
    expiring_7_days = []
    expired_batches = []

    for b in batches:
        rem = (b.expiry_date - today).days
        st = calculate_expiry_status(rem, settings_obj)
        status_counts[st] += 1
        status_qty[st] += b.available_quantity

        item = {
            "id": b.id,
            "medicine_id": b.medicine_id,
            "medicine_name": b.medicine.name,
            "generic_name": b.medicine.generic_name,
            "brand": b.medicine.brand,
            "category_name": b.medicine.category.name,
            "unit_type": b.medicine.unit_type,
            "batch_number": b.batch_number,
            "available_quantity": b.available_quantity,
            "expiry_date": b.expiry_date.isoformat(),
            "remaining_days": rem,
            "expiry_status": st,
        }

        if st == "EXPIRED":
            expired_stock_quantity += b.available_quantity
            expired_batches.append(item)
        else:
            total_stock_quantity += b.available_quantity
            if rem <= settings_obj.upcoming_expiry_days:
                expiring_90_days.append(item)
            if rem <= settings_obj.warning_expiry_days:
                expiring_30_days.append(item)
            if rem <= settings_obj.critical_expiry_days:
                expiring_7_days.append(item)

    medicines = list(
        Medicine.objects.select_related("category")
        .annotate(
            saleable_stock=Coalesce(
                Sum(
                    "batches__available_quantity",
                    filter=Q(batches__expiry_date__gte=today, batches__available_quantity__gt=0),
                ),
                Value(0),
                output_field=IntegerField(),
            )
        )
        .order_by("name")
    )

    zero_stock_medicines = []
    low_stock_medicines = []
    for med in medicines:
        row = {
            "id": med.id,
            "name": med.name,
            "generic_name": med.generic_name,
            "brand": med.brand,
            "category_name": med.category.name,
            "unit_type": med.unit_type,
            "minimum_stock_level": med.minimum_stock_level,
            "saleable_stock": med.saleable_stock,
        }
        if med.saleable_stock == 0:
            zero_stock_medicines.append(row)
        elif med.saleable_stock <= med.minimum_stock_level:
            low_stock_medicines.append(row)

    # Monthly stock overview (last 6 months from real StockTransaction records)
    month_list = _month_sequence(today, 6)
    first_month_key = month_list[0][0]
    first_year, first_month = map(int, first_month_key.split("-"))
    window_start = date(first_year, first_month, 1)

    monthly_buckets = {k: {"stock_in": 0, "stock_out": 0} for k, _ in month_list}
    txs = StockTransaction.objects.filter(created_at__date__gte=window_start).only(
        "created_at", "quantity_change"
    )
    for tx in txs:
        local_dt = timezone.localtime(tx.created_at)
        key = local_dt.strftime("%Y-%m")
        if key in monthly_buckets:
            if tx.quantity_change >= 0:
                monthly_buckets[key]["stock_in"] += tx.quantity_change
            else:
                monthly_buckets[key]["stock_out"] += abs(tx.quantity_change)

    monthly_stock_overview = [
        {
            "month": label,
            "month_key": key,
            "stock_in": monthly_buckets[key]["stock_in"],
            "stock_out": monthly_buckets[key]["stock_out"],
            "net_change": monthly_buckets[key]["stock_in"] - monthly_buckets[key]["stock_out"],
        }
        for key, label in month_list
    ]

    # Category-wise medicine stock
    cat_qs = (
        MedicineCategory.objects.annotate(
            medicine_count=Coalesce(Sum(Value(0)), Value(0)),
        )
        .order_by("name")
    )
    cat_agg = defaultdict(lambda: {"medicine_count": 0, "stock_quantity": 0})
    for med in medicines:
        cat_agg[med.category.name]["medicine_count"] += 1
        cat_agg[med.category.name]["stock_quantity"] += med.saleable_stock

    category_stock = [
        {
            "category": cat_name,
            "medicine_count": vals["medicine_count"],
            "stock_quantity": vals["stock_quantity"],
        }
        for cat_name, vals in sorted(cat_agg.items(), key=lambda x: x[1]["stock_quantity"], reverse=True)
    ]

    expiry_distribution = [
        {"name": "Normal (>90d)", "status": "NORMAL", "batches": status_counts["NORMAL"], "quantity": status_qty["NORMAL"], "color": "#16a34a"},
        {"name": f"Upcoming ({settings_obj.warning_expiry_days + 1}-{settings_obj.upcoming_expiry_days}d)", "status": "UPCOMING", "batches": status_counts["UPCOMING"], "quantity": status_qty["UPCOMING"], "color": "#0d9488"},
        {"name": f"Warning ({settings_obj.critical_expiry_days + 1}-{settings_obj.warning_expiry_days}d)", "status": "WARNING", "batches": status_counts["WARNING"], "quantity": status_qty["WARNING"], "color": "#d97706"},
        {"name": f"Critical (0-{settings_obj.critical_expiry_days}d)", "status": "CRITICAL", "batches": status_counts["CRITICAL"], "quantity": status_qty["CRITICAL"], "color": "#ea580c"},
        {"name": "Expired", "status": "EXPIRED", "batches": status_counts["EXPIRED"], "quantity": status_qty["EXPIRED"], "color": "#dc2626"},
    ]

    upcoming_expiry_summary = [
        {"bucket": "Expired", "batches": status_counts["EXPIRED"], "quantity": status_qty["EXPIRED"]},
        {"bucket": f"0-{settings_obj.critical_expiry_days}d", "batches": status_counts["CRITICAL"], "quantity": status_qty["CRITICAL"]},
        {"bucket": f"{settings_obj.critical_expiry_days + 1}-{settings_obj.warning_expiry_days}d", "batches": status_counts["WARNING"], "quantity": status_qty["WARNING"]},
        {"bucket": f"{settings_obj.warning_expiry_days + 1}-{settings_obj.upcoming_expiry_days}d", "batches": status_counts["UPCOMING"], "quantity": status_qty["UPCOMING"]},
        {"bucket": f">{settings_obj.upcoming_expiry_days}d", "batches": status_counts["NORMAL"], "quantity": status_qty["NORMAL"]},
    ]

    unread_notifications_count = Notification.objects.filter(is_read=False).count()

    return {
        "thresholds": {
            "upcoming_expiry_days": settings_obj.upcoming_expiry_days,
            "warning_expiry_days": settings_obj.warning_expiry_days,
            "critical_expiry_days": settings_obj.critical_expiry_days,
            "currency_symbol": settings_obj.currency_symbol,
        },
        "summary_cards": {
            "total_medicines": len(medicines),
            "total_stock_quantity": total_stock_quantity,
            "expired_stock_quantity": expired_stock_quantity,
            "near_expiry_medicines": status_counts["UPCOMING"] + status_counts["WARNING"],
            "upcoming_90_count": len(expiring_90_days),
            "warning_30_count": status_counts["WARNING"],
            "critical_expiry_medicines": status_counts["CRITICAL"],
            "expired_medicines": status_counts["EXPIRED"],
            "out_of_stock_medicines": len(zero_stock_medicines),
            "low_stock_medicines": len(low_stock_medicines),
            "unread_notifications": unread_notifications_count,
        },
        "charts": {
            "monthly_stock_overview": monthly_stock_overview,
            "expiry_distribution": expiry_distribution,
            "category_stock": category_stock,
            "upcoming_expiry_summary": upcoming_expiry_summary,
        },
        "alerts": {
            "expiring_90_days": expiring_90_days,
            "expiring_30_days": expiring_30_days,
            "expiring_7_days": expiring_7_days,
            "expired_batches": expired_batches,
            "zero_stock_medicines": zero_stock_medicines,
            "low_stock_medicines": low_stock_medicines,
        },
    }
