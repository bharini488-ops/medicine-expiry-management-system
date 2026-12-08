"""Management command to securely create the single pharmacy owner account."""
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


class Command(BaseCommand):
    help = "Create the single authorized Pharmacy Owner / Admin account."

    def add_arguments(self, parser):
        parser.add_argument("--username", type=str, help="Owner login username")
        parser.add_argument("--email", type=str, help="Owner email address")
        parser.add_argument("--password", type=str, help="Owner password (prefer env or interactive prompt)")
        parser.add_argument("--full-name", type=str, help="Owner full name")
        parser.add_argument("--pharmacy-name", type=str, help="Pharmacy display name")
        parser.add_argument("--phone", type=str, default="", help="Pharmacy contact phone")
        parser.add_argument("--address", type=str, default="", help="Pharmacy street address")
        parser.add_argument("--license-number", type=str, default="", help="Drug license number")
        parser.add_argument("--primary-owner", action="store_true", help="Mark account as protected Primary Owner")
        parser.add_argument("--update", action="store_true", help="Update existing owner profile if already present")

    def handle(self, *args, **options):
        username = (options["username"] or os.environ.get("OWNER_USERNAME") or "").strip()
        email = (options["email"] or os.environ.get("OWNER_EMAIL") or "").strip()
        full_name = (options["full_name"] or os.environ.get("OWNER_FULL_NAME") or "").strip()
        pharmacy_name = (options["pharmacy_name"] or os.environ.get("OWNER_PHARMACY_NAME") or "").strip()
        password = options["password"] or os.environ.get("OWNER_PASSWORD") or ""

        if not username and not options["update"]:
            username = input("Admin username: ").strip()

        existing_owner = (
            User.objects.filter(username__iexact=username).first()
            if username
            else User.objects.filter(is_superuser=True).first()
        )
        if existing_owner and not options["update"]:
            self.stdout.write(
                self.style.WARNING(
                    f"Admin account '{existing_owner.username}' already exists. "
                    "Pass --update to update profile/password or use reset_owner_password."
                )
            )
            return

        if not existing_owner:
            if not email:
                email = input("Admin email (optional): ").strip()
            if not full_name:
                full_name = input("Admin full name: ").strip() or username
            if not pharmacy_name:
                pharmacy_name = input("Pharmacy name: ").strip() or "MedVault Care Pharmacy"
            if not password:
                password = getpass.getpass("Admin password: ")
                confirm = getpass.getpass("Confirm password: ")
                if password != confirm:
                    raise CommandError("Passwords do not match.")

            if not username or not password:
                raise CommandError("Username and password are required.")

            temp_user = User(username=username, email=email)
            try:
                validate_password(password, temp_user)
            except ValidationError as exc:
                raise CommandError("; ".join(exc.messages))

        with transaction.atomic():
            if existing_owner:
                user = existing_owner
                if not user.is_superuser:
                    user.is_superuser = True
                    user.is_staff = True
                if username:
                    user.username = username
                if email:
                    user.email = email
                if password:
                    try:
                        validate_password(password, user)
                    except ValidationError as exc:
                        raise CommandError("; ".join(exc.messages))
                    user.set_password(password)
                user.save()
                profile, _ = OwnerProfile.objects.get_or_create(
                    user=user,
                    defaults={
                        "full_name": full_name or user.username,
                        "pharmacy_name": pharmacy_name or "MedVault Care Pharmacy",
                    },
                )
                if full_name:
                    profile.full_name = full_name
                if pharmacy_name:
                    profile.pharmacy_name = pharmacy_name
                if options["phone"]:
                    profile.phone = options["phone"]
                if options["address"]:
                    profile.address = options["address"]
                if options["license_number"]:
                    profile.license_number = options["license_number"]
                if options["primary_owner"] or not OwnerProfile.objects.filter(is_primary_owner=True).exists():
                    profile.is_primary_owner = True
                profile.save()
                SystemSettings.get_solo()
                self.stdout.write(self.style.SUCCESS(f"Updated admin account '{user.username}'."))
            else:
                has_primary = OwnerProfile.objects.filter(is_primary_owner=True).exists()
                user = User.objects.create_superuser(
                    username=username,
                    email=email,
                    password=password,
                )
                OwnerProfile.objects.create(
                    user=user,
                    full_name=full_name or username,
                    pharmacy_name=pharmacy_name or "MedVault Care Pharmacy",
                    phone=options["phone"],
                    address=options["address"],
                    license_number=options["license_number"],
                    is_primary_owner=bool(options["primary_owner"] or not has_primary),
                )
                SystemSettings.get_solo()
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Created pharmacy admin account '{user.username}' for '{pharmacy_name or 'MedVault Care Pharmacy'}'."
                    )
                )
