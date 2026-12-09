"""Ensure a single primary Pharmacy Owner account exists for first-time setup."""
import getpass
import os
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import OwnerProfile
from alerts.models import SystemSettings

User = get_user_model()

DEFAULT_DEMO_USERNAME = "Harini@2007"
DEFAULT_DEMO_EMAIL = "harini@medvaultrx.local"
DEFAULT_DEMO_FULL_NAME = "Harini"
DEFAULT_DEMO_PHARMACY = "MedVault Care Pharmacy"
DEFAULT_DEMO_PASSWORD = "MedVault@2026"


class Command(BaseCommand):
    help = "Create the primary Pharmacy Owner account if none exists yet."

    def add_arguments(self, parser):
        parser.add_argument(
            "--auto",
            action="store_true",
            help="Create the default demo owner without interactive prompts (uses OWNER_* env vars if set).",
        )
        parser.add_argument("--username", type=str, help="Owner login username")
        parser.add_argument("--email", type=str, help="Owner email address")
        parser.add_argument("--password", type=str, help="Owner password")
        parser.add_argument("--full-name", type=str, help="Owner full name")
        parser.add_argument("--pharmacy-name", type=str, help="Pharmacy display name")

    def handle(self, *args, **options):
        existing_owner = User.objects.filter(is_superuser=True).order_by("id").first()
        if existing_owner:
            SystemSettings.get_solo()
            self.stdout.write(
                self.style.SUCCESS(
                    f"Owner account already exists ('{existing_owner.username}'). Skipping creation."
                )
            )
            return

        auto = bool(options["auto"])
        username = (options["username"] or os.environ.get("OWNER_USERNAME") or "").strip()
        email = (options["email"] or os.environ.get("OWNER_EMAIL") or "").strip()
        full_name = (options["full_name"] or os.environ.get("OWNER_FULL_NAME") or "").strip()
        pharmacy_name = (options["pharmacy_name"] or os.environ.get("OWNER_PHARMACY_NAME") or "").strip()
        password = options["password"] or os.environ.get("OWNER_PASSWORD") or ""

        if auto:
            username = username or DEFAULT_DEMO_USERNAME
            email = email or DEFAULT_DEMO_EMAIL
            full_name = full_name or DEFAULT_DEMO_FULL_NAME
            pharmacy_name = pharmacy_name or DEFAULT_DEMO_PHARMACY
            password = password or DEFAULT_DEMO_PASSWORD
        else:
            if not username:
                entered = input(f"Admin username [Enter for '{DEFAULT_DEMO_USERNAME}']: ").strip()
                username = entered or DEFAULT_DEMO_USERNAME
            if not email:
                entered = input(f"Admin email [Enter for '{DEFAULT_DEMO_EMAIL}']: ").strip()
                email = entered or DEFAULT_DEMO_EMAIL
            if not full_name:
                entered = input(f"Admin full name [Enter for '{DEFAULT_DEMO_FULL_NAME}']: ").strip()
                full_name = entered or DEFAULT_DEMO_FULL_NAME
            if not pharmacy_name:
                entered = input(f"Pharmacy name [Enter for '{DEFAULT_DEMO_PHARMACY}']: ").strip()
                pharmacy_name = entered or DEFAULT_DEMO_PHARMACY
            if not password:
                entered_pw = getpass.getpass(
                    f"Admin password [Enter for demo password '{DEFAULT_DEMO_PASSWORD}']: "
                )
                if entered_pw:
                    confirm = getpass.getpass("Confirm password: ")
                    if entered_pw != confirm:
                        raise CommandError("Passwords do not match.")
                    password = entered_pw
                else:
                    password = DEFAULT_DEMO_PASSWORD

        temp_user = User(username=username, email=email)
        try:
            validate_password(password, temp_user)
        except ValidationError as exc:
            raise CommandError("; ".join(exc.messages))

        with transaction.atomic():
            user = User.objects.create_superuser(
                username=username,
                email=email,
                password=password,
            )
            OwnerProfile.objects.create(
                user=user,
                full_name=full_name,
                pharmacy_name=pharmacy_name,
                is_primary_owner=True,
            )
            SystemSettings.get_solo()

        pw_note = f" | password='{DEFAULT_DEMO_PASSWORD}'" if password == DEFAULT_DEMO_PASSWORD else ""
        self.stdout.write(
            self.style.SUCCESS(
                f"Primary Owner created: username='{user.username}', email='{user.email}'{pw_note}."
            )
        )
