"""Serializers for single-owner authentication, password recovery, and profile."""
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from .models import OwnerProfile, PasswordResetToken

User = get_user_model()


def _find_active_owner(identifier: str):
    """Find the single active pharmacy owner by username or email."""
    ident = (identifier or "").strip()
    if not ident:
        return None
    return (
        User.objects.filter(is_superuser=True, is_active=True)
        .filter(Q(username__iexact=ident) | Q(email__iexact=ident))
        .first()
    )


def is_user_primary_owner(user) -> bool:
    """Return True if this user is the protected Primary Owner."""
    profile = getattr(user, "owner_profile", None)
    if profile and profile.is_primary_owner:
        return True
    if not OwnerProfile.objects.filter(is_primary_owner=True).exists():
        first_super = User.objects.filter(is_superuser=True).order_by("id").first()
        return bool(first_super and user.pk == first_super.pk)
    return False


class OwnerProfileSerializer(serializers.ModelSerializer):
    """Read/write serializer combining User identity and OwnerProfile details."""

    id = serializers.IntegerField(source="user.id", read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    email = serializers.EmailField(source="user.email", allow_blank=True, required=False)
    last_login = serializers.DateTimeField(source="user.last_login", read_only=True)
    role = serializers.SerializerMethodField()

    class Meta:
        model = OwnerProfile
        fields = [
            "id",
            "username",
            "email",
            "role",
            "is_primary_owner",
            "full_name",
            "pharmacy_name",
            "phone",
            "address",
            "license_number",
            "gst_number",
            "last_login",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "username", "role", "is_primary_owner", "last_login", "created_at", "updated_at"]

    def get_role(self, _obj) -> str:
        return "ADMIN / OWNER"

    def validate_email(self, value: str) -> str:
        cleaned = (value or "").strip().lower()
        if not cleaned:
            return ""
        user = self.instance.user if self.instance else None
        qs = User.objects.filter(email__iexact=cleaned)
        if user:
            qs = qs.exclude(pk=user.pk)
        if qs.exists():
            raise serializers.ValidationError("This email address is already in use.")
        return cleaned

    def update(self, instance, validated_data):
        user_data = validated_data.pop("user", {})
        if "email" in user_data:
            instance.user.email = user_data["email"]
            instance.user.save(update_fields=["email"])
        return super().update(instance, validated_data)


class OwnerLoginSerializer(serializers.Serializer):
    """Authenticate the pharmacy owner using email or username and password."""

    identifier = serializers.CharField(max_length=254)
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    remember_me = serializers.BooleanField(default=False, required=False)

    def validate(self, attrs):
        identifier = attrs.get("identifier", "").strip()
        password = attrs.get("password", "")
        remember_me = bool(attrs.get("remember_me", False))

        user = _find_active_owner(identifier)
        if not user or not user.check_password(password):
            raise serializers.ValidationError("Invalid email/username or password.")

        refresh = RefreshToken.for_user(user)
        if not remember_me:
            refresh.set_exp(lifetime=timedelta(hours=12))

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])

        profile, _ = OwnerProfile.objects.get_or_create(
            user=user,
            defaults={
                "full_name": user.get_full_name() or user.username,
                "pharmacy_name": "MedVault Care Pharmacy",
            },
        )

        return {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "remember_me": remember_me,
            "owner": OwnerProfileSerializer(profile).data,
        }


class ForgotPasswordSerializer(serializers.Serializer):
    """Validate forgot-password request identifier."""

    identifier = serializers.CharField(max_length=254)

    def get_owner(self):
        return _find_active_owner(self.validated_data["identifier"])


class ResetPasswordSerializer(serializers.Serializer):
    """Verify OTP code and set a new validated owner password."""

    identifier = serializers.CharField(max_length=254)
    otp = serializers.CharField(min_length=6, max_length=6)
    new_password = serializers.CharField(write_only=True)
    confirm_password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})

        user = _find_active_owner(attrs["identifier"])
        if not user:
            raise serializers.ValidationError({"otp": "Invalid or expired verification code."})

        token_obj = (
            PasswordResetToken.objects.filter(
                user=user,
                is_used=False,
                expires_at__gt=timezone.now(),
            )
            .order_by("-created_at")
            .first()
        )
        if not token_obj or token_obj.attempts >= 5:
            raise serializers.ValidationError({"otp": "Invalid or expired verification code."})

        if not check_password(attrs["otp"].strip(), token_obj.otp_hash):
            token_obj.attempts += 1
            if token_obj.attempts >= 5:
                token_obj.is_used = True
            token_obj.save(update_fields=["attempts", "is_used"])
            raise serializers.ValidationError({"otp": "Invalid or expired verification code."})

        try:
            validate_password(attrs["new_password"], user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)})

        attrs["user"] = user
        attrs["token_obj"] = token_obj
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    """Authenticated owner password change serializer."""

    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)
    confirm_password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": "Current password is incorrect."})
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "New passwords do not match."})
        try:
            validate_password(attrs["new_password"], user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)})
        return attrs


class AdminAccountSerializer(serializers.ModelSerializer):
    """Read serializer for Admin / Owner accounts."""

    full_name = serializers.SerializerMethodField()
    pharmacy_name = serializers.SerializerMethodField()
    phone = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    is_primary_owner = serializers.SerializerMethodField()
    is_current_user = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "full_name",
            "pharmacy_name",
            "phone",
            "role",
            "is_primary_owner",
            "is_active",
            "is_current_user",
            "last_login",
            "date_joined",
        ]

    def get_full_name(self, obj) -> str:
        profile = getattr(obj, "owner_profile", None)
        return profile.full_name if profile and profile.full_name else obj.username

    def get_pharmacy_name(self, obj) -> str:
        profile = getattr(obj, "owner_profile", None)
        return profile.pharmacy_name if profile else "MedVault Care Pharmacy"

    def get_phone(self, obj) -> str:
        profile = getattr(obj, "owner_profile", None)
        return profile.phone if profile else ""

    def get_role(self, obj) -> str:
        return "PRIMARY OWNER" if is_user_primary_owner(obj) else "ADMIN"

    def get_is_primary_owner(self, obj) -> bool:
        return is_user_primary_owner(obj)

    def get_is_current_user(self, obj) -> bool:
        request = self.context.get("request")
        return bool(request and request.user and request.user.pk == obj.pk)


class AdminAccountCreateSerializer(serializers.Serializer):
    """Create an additional ADMIN / OWNER account with validated credentials."""

    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True)
    confirm_password = serializers.CharField(write_only=True)

    def validate_username(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Admin ID / username cannot be blank.")
        if User.objects.filter(username__iexact=cleaned).exists():
            raise serializers.ValidationError("An account with this Admin ID / username already exists.")
        return cleaned

    def validate_email(self, value: str) -> str:
        cleaned = (value or "").strip().lower()
        if cleaned and User.objects.filter(email__iexact=cleaned).exists():
            raise serializers.ValidationError("This email address is already registered to another account.")
        return cleaned

    def validate(self, attrs):
        if attrs["password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        temp_user = User(username=attrs["username"], email=attrs.get("email", ""))
        try:
            validate_password(attrs["password"], temp_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs

