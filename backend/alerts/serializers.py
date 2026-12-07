"""Serializers for notifications and configurable system alert settings."""
from rest_framework import serializers

from .models import Notification, SystemSettings


class NotificationSerializer(serializers.ModelSerializer):
    """Serializer for alert notifications."""

    medicine_name = serializers.CharField(source="medicine.name", read_only=True, default=None)
    batch_number = serializers.CharField(source="batch.batch_number", read_only=True, default=None)
    expiry_date = serializers.DateField(source="batch.expiry_date", read_only=True, default=None)
    alert_type_display = serializers.CharField(source="get_alert_type_display", read_only=True)

    class Meta:
        model = Notification
        fields = [
            "id",
            "alert_type",
            "alert_type_display",
            "severity",
            "title",
            "message",
            "medicine",
            "medicine_name",
            "batch",
            "batch_number",
            "expiry_date",
            "is_read",
            "read_at",
            "is_resolved",
            "emailed_at",
            "created_at",
            "updated_at",
        ]


class SystemSettingsSerializer(serializers.ModelSerializer):
    """Serializer for SystemSettings with masked SMTP password handling."""

    smtp_password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_smtp_password = serializers.SerializerMethodField()

    class Meta:
        model = SystemSettings
        fields = [
            "upcoming_expiry_days",
            "warning_expiry_days",
            "critical_expiry_days",
            "enable_email_alerts",
            "alert_recipient_email",
            "smtp_host",
            "smtp_port",
            "smtp_username",
            "smtp_password",
            "has_smtp_password",
            "smtp_use_tls",
            "auto_refresh_alerts_on_dashboard",
            "low_stock_alert_enabled",
            "currency_symbol",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]

    def get_has_smtp_password(self, obj) -> bool:
        return bool(obj.smtp_password)

    def validate(self, attrs):
        upcoming = attrs.get("upcoming_expiry_days", getattr(self.instance, "upcoming_expiry_days", 90))
        warning = attrs.get("warning_expiry_days", getattr(self.instance, "warning_expiry_days", 30))
        critical = attrs.get("critical_expiry_days", getattr(self.instance, "critical_expiry_days", 7))
        if not (0 <= critical < warning < upcoming):
            raise serializers.ValidationError(
                "Thresholds must satisfy: 0 <= Critical Days < Warning Days < Upcoming Days."
            )
        return attrs

    def update(self, instance, validated_data):
        smtp_password = validated_data.pop("smtp_password", None)
        if smtp_password:
            instance.smtp_password = smtp_password
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance
