"""API views for single-owner authentication and profile management."""
import logging
import secrets
from datetime import timedelta
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.core.mail import get_connection, send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.views import TokenRefreshView

from alerts.models import SystemSettings
from .models import OwnerProfile, PasswordResetToken
from .permissions import IsPharmacyOwner
from .serializers import (
    AdminAccountCreateSerializer,
    AdminAccountSerializer,
    ChangePasswordSerializer,
    ForgotPasswordSerializer,
    OwnerLoginSerializer,
    OwnerProfileSerializer,
    ResetPasswordSerializer,
    is_user_primary_owner,
)

User = get_user_model()

logger = logging.getLogger(__name__)


def _send_reset_email(recipient_email: str, username: str, otp: str) -> None:
    """Dispatch password reset OTP using SystemSettings SMTP if configured, else default backend."""
    sys_settings = SystemSettings.get_solo()
    subject = "MedVault Rx — Owner Password Reset Verification Code"
    message = (
        f"Hello {username},\n\n"
        f"Your 6-digit password reset verification code is: {otp}\n\n"
        "This code expires in 15 minutes. If you did not request this reset, ignore this email.\n"
    )
    if sys_settings.smtp_host and sys_settings.smtp_username and sys_settings.smtp_password:
        connection = get_connection(
            backend="django.core.mail.backends.smtp.EmailBackend",
            host=sys_settings.smtp_host,
            port=sys_settings.smtp_port,
            username=sys_settings.smtp_username,
            password=sys_settings.smtp_password,
            use_tls=sys_settings.smtp_use_tls,
            fail_silently=False,
        )
        send_mail(
            subject,
            message,
            sys_settings.smtp_username or settings.DEFAULT_FROM_EMAIL,
            [recipient_email],
            connection=connection,
        )
    else:
        send_mail(
            subject,
            message,
            settings.DEFAULT_FROM_EMAIL,
            [recipient_email],
            fail_silently=False,
        )


class OwnerLoginView(APIView):
    """Authenticate the single pharmacy owner and issue JWT tokens."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = OwnerLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)


class OwnerTokenRefreshView(TokenRefreshView):
    """Refresh JWT access token."""

    permission_classes = [permissions.AllowAny]


class OwnerLogoutView(APIView):
    """Revoke refresh token on logout."""

    permission_classes = [IsPharmacyOwner]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except TokenError:
                pass
        return Response({"detail": "Logged out securely."}, status=status.HTTP_200_OK)


class ForgotPasswordView(APIView):
    """Generate and email a short-lived password reset verification code."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        owner = serializer.get_owner()

        if owner and owner.email:
            otp = f"{secrets.randbelow(1_000_000):06d}"
            with transaction.atomic():
                PasswordResetToken.objects.filter(user=owner, is_used=False).update(is_used=True)
                PasswordResetToken.objects.create(
                    user=owner,
                    otp_hash=make_password(otp),
                    expires_at=timezone.now() + timedelta(minutes=15),
                )
            try:
                _send_reset_email(owner.email, owner.username, otp)
            except Exception as exc:
                logger.warning("Failed to dispatch password reset email: %s", exc)

        return Response(
            {
                "detail": (
                    "If a matching owner account exists, a 6-digit verification code has been sent "
                    "to the registered email (or server email console in local development)."
                )
            },
            status=status.HTTP_200_OK,
        )


class ResetPasswordView(APIView):
    """Verify reset OTP code and update owner password."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        token_obj = serializer.validated_data["token_obj"]
        new_password = serializer.validated_data["new_password"]

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            token_obj.is_used = True
            token_obj.save(update_fields=["is_used"])
            for outstanding in OutstandingToken.objects.filter(user=user):
                BlacklistedToken.objects.get_or_create(token=outstanding)

        return Response(
            {"detail": "Password has been reset successfully. Please sign in with your new password."},
            status=status.HTTP_200_OK,
        )


class OwnerProfileView(APIView):
    """Retrieve or update the pharmacy owner profile."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        profile, _ = OwnerProfile.objects.get_or_create(
            user=request.user,
            defaults={
                "full_name": request.user.get_full_name() or request.user.username,
                "pharmacy_name": "MedVault Care Pharmacy",
            },
        )
        return Response(OwnerProfileSerializer(profile).data, status=status.HTTP_200_OK)

    def put(self, request):
        profile, _ = OwnerProfile.objects.get_or_create(
            user=request.user,
            defaults={
                "full_name": request.user.get_full_name() or request.user.username,
                "pharmacy_name": "MedVault Care Pharmacy",
            },
        )
        serializer = OwnerProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request):
        return self.put(request)


class ChangePasswordView(APIView):
    """Change owner password while authenticated."""

    permission_classes = [IsPharmacyOwner]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        return Response({"detail": "Password changed successfully."}, status=status.HTTP_200_OK)


class AdminAccountListCreateView(APIView):
    """List existing Admin / Owner accounts or create a new Admin / Owner account."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        admins = User.objects.filter(is_superuser=True).select_related("owner_profile").order_by("id")
        return Response(
            AdminAccountSerializer(admins, many=True, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = AdminAccountCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        current_profile = OwnerProfile.objects.filter(user=request.user).first()
        default_pharmacy = current_profile.pharmacy_name if current_profile else "MedVault Care Pharmacy"

        with transaction.atomic():
            new_admin = User.objects.create_superuser(
                username=data["username"],
                email=data.get("email", ""),
                password=data["password"],
            )
            OwnerProfile.objects.create(
                user=new_admin,
                full_name=(data.get("full_name") or "").strip() or data["username"],
                pharmacy_name=default_pharmacy,
                phone=(data.get("phone") or "").strip(),
                is_primary_owner=False,
            )

        return Response(
            AdminAccountSerializer(new_admin, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class AdminAccountDetailView(APIView):
    """Activate/deactivate or remove another Admin account (Primary Owner & self protected)."""

    permission_classes = [IsPharmacyOwner]

    def patch(self, request, pk: int):
        target = User.objects.filter(pk=pk, is_superuser=True).select_related("owner_profile").first()
        if not target:
            return Response({"error": "Admin account not found."}, status=status.HTTP_404_NOT_FOUND)
        if is_user_primary_owner(target):
            return Response(
                {"error": "The Primary Owner account is protected and cannot be disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if target.pk == request.user.pk:
            return Response(
                {"error": "You cannot deactivate your own currently signed-in admin account."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        is_active = bool(request.data.get("is_active", not target.is_active))
        target.is_active = is_active
        target.save(update_fields=["is_active"])
        if not is_active:
            for outstanding in OutstandingToken.objects.filter(user=target):
                BlacklistedToken.objects.get_or_create(token=outstanding)

        return Response(
            AdminAccountSerializer(target, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk: int):
        target = User.objects.filter(pk=pk, is_superuser=True).select_related("owner_profile").first()
        if not target:
            return Response({"error": "Admin account not found."}, status=status.HTTP_404_NOT_FOUND)
        if is_user_primary_owner(target):
            return Response(
                {"error": "The Primary Owner account is protected and cannot be deleted."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if target.pk == request.user.pk:
            return Response(
                {"error": "You cannot delete your own currently signed-in admin account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
