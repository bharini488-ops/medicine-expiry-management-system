"""API views for dashboard analytics, expiry monitor, notifications, and settings."""
from datetime import timedelta
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsPharmacyOwner
from inventory.models import MedicineBatch
from inventory.serializers import MedicineBatchSerializer
from .models import Notification, SystemSettings
from .serializers import NotificationSerializer, SystemSettingsSerializer
from .services import get_dashboard_payload, sync_alerts_and_notifications


class AlertPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class DashboardOverviewView(APIView):
    """Live pharmacy dashboard metrics, Recharts datasets, and active alerts."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        return Response(get_dashboard_payload(), status=status.HTTP_200_OK)


class ExpiryMonitorView(APIView):
    """Filterable batch-wise expiry tracking monitor."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        settings_obj = SystemSettings.get_solo()
        today = timezone.localdate()

        qs = MedicineBatch.objects.select_related("medicine", "medicine__category").filter(
            available_quantity__gt=0
        )

        status_filter = (request.query_params.get("status") or "").strip().upper()
        crit_end = today + timedelta(days=settings_obj.critical_expiry_days)
        warn_end = today + timedelta(days=settings_obj.warning_expiry_days)
        up_end = today + timedelta(days=settings_obj.upcoming_expiry_days)

        if status_filter == "EXPIRED":
            qs = qs.filter(expiry_date__lt=today)
        elif status_filter == "CRITICAL":
            qs = qs.filter(expiry_date__gte=today, expiry_date__lte=crit_end)
        elif status_filter == "WARNING":
            qs = qs.filter(expiry_date__gt=crit_end, expiry_date__lte=warn_end)
        elif status_filter == "UPCOMING":
            qs = qs.filter(expiry_date__gt=warn_end, expiry_date__lte=up_end)
        elif status_filter == "NORMAL":
            qs = qs.filter(expiry_date__gt=up_end)
        elif status_filter == "AT_RISK":
            qs = qs.filter(expiry_date__lte=up_end)

        category_id = request.query_params.get("category")
        if category_id:
            qs = qs.filter(medicine__category_id=category_id)

        search = (request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(medicine__name__icontains=search)
                | Q(medicine__generic_name__icontains=search)
                | Q(batch_number__icontains=search)
                | Q(supplier_name__icontains=search)
            )

        qs = qs.order_by("expiry_date", "id")

        paginator = AlertPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = MedicineBatchSerializer(page, many=True, context={"settings_obj": settings_obj})
        return paginator.get_paginated_response(serializer.data)


class NotificationListView(APIView):
    """List and filter notifications with unread badge counts."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        qs = Notification.objects.select_related("medicine", "batch").all()

        is_read = request.query_params.get("is_read")
        if is_read == "true":
            qs = qs.filter(is_read=True)
        elif is_read == "false":
            qs = qs.filter(is_read=False)

        alert_type = (request.query_params.get("alert_type") or "").strip().upper()
        if alert_type:
            qs = qs.filter(alert_type=alert_type)

        severity = (request.query_params.get("severity") or "").strip().upper()
        if severity:
            qs = qs.filter(severity=severity)

        include_resolved = request.query_params.get("include_resolved", "true")
        if include_resolved == "false":
            qs = qs.filter(is_resolved=False)

        search = (request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(title__icontains=search)
                | Q(message__icontains=search)
                | Q(medicine__name__icontains=search)
                | Q(batch__batch_number__icontains=search)
            )

        unread_count = Notification.objects.filter(is_read=False).count()

        paginator = AlertPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = NotificationSerializer(page, many=True)
        resp = paginator.get_paginated_response(serializer.data)
        resp.data["unread_count"] = unread_count
        return resp


class NotificationUnreadCountView(APIView):
    """Fast unread notification counter for the top navbar bell."""

    permission_classes = [IsPharmacyOwner]

    def get(self, _request):
        unread = Notification.objects.filter(is_read=False).count()
        active_critical = Notification.objects.filter(
            is_resolved=False, severity__in=["CRITICAL", "EXPIRED"]
        ).count()
        return Response(
            {"unread_count": unread, "critical_active_count": active_critical},
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(APIView):
    """Mark a single notification as read (or toggle)."""

    permission_classes = [IsPharmacyOwner]

    def post(self, request, pk: int):
        notif = Notification.objects.filter(pk=pk).first()
        if not notif:
            return Response({"error": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)
        mark_as_read = request.data.get("is_read", True)
        notif.is_read = bool(mark_as_read)
        notif.read_at = timezone.now() if notif.is_read else None
        notif.save(update_fields=["is_read", "read_at", "updated_at"])
        return Response(NotificationSerializer(notif).data, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(APIView):
    """Mark all unread notifications as read."""

    permission_classes = [IsPharmacyOwner]

    def post(self, _request):
        updated = Notification.objects.filter(is_read=False).update(
            is_read=True, read_at=timezone.now()
        )
        return Response({"marked_read": updated, "unread_count": 0}, status=status.HTTP_200_OK)


class RefreshAlertsView(APIView):
    """Manually trigger immediate expiry and low-stock alert evaluation."""

    permission_classes = [IsPharmacyOwner]

    def post(self, request):
        send_emails = bool(request.data.get("send_emails", False))
        summary = sync_alerts_and_notifications(send_emails=send_emails)
        return Response(summary, status=status.HTTP_200_OK)


class SystemSettingsView(APIView):
    """Retrieve or update configurable alert thresholds and email preferences."""

    permission_classes = [IsPharmacyOwner]

    def get(self, _request):
        settings_obj = SystemSettings.get_solo()
        return Response(SystemSettingsSerializer(settings_obj).data, status=status.HTTP_200_OK)

    def put(self, request):
        settings_obj = SystemSettings.get_solo()
        serializer = SystemSettingsSerializer(settings_obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        sync_alerts_and_notifications(send_emails=False)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request):
        return self.put(request)
