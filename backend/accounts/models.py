"""Accounts models for the single Pharmacy Owner / Admin."""
from django.conf import settings
from django.db import models


class OwnerProfile(models.Model):
    """Profile metadata for the single pharmacy owner account."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="owner_profile",
    )
    full_name = models.CharField(max_length=150)
    pharmacy_name = models.CharField(max_length=200)
    phone = models.CharField(max_length=30, blank=True)
    address = models.TextField(blank=True)
    license_number = models.CharField(max_length=100, blank=True)
    gst_number = models.CharField(max_length=50, blank=True)
    is_primary_owner = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Owner Profile"
        verbose_name_plural = "Owner Profiles"

    def __str__(self) -> str:
        return f"{self.full_name} ({self.pharmacy_name})"


class PasswordResetToken(models.Model):
    """Short-lived hashed OTP token for owner password recovery."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_tokens",
    )
    otp_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField(db_index=True)
    is_used = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Reset token for {self.user.username} (used={self.is_used})"
