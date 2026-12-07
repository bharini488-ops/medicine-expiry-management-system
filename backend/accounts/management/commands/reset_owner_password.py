"""Management command to reset the pharmacy owner password securely from CLI."""
import getpass
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

User = get_user_model()


class Command(BaseCommand):
    help = "Reset the single pharmacy owner password securely."

    def add_arguments(self, parser):
        parser.add_argument("--password", type=str, help="New owner password (prefer interactive prompt)")

    def handle(self, *args, **options):
        owner = User.objects.filter(is_superuser=True).first()
        if not owner:
            raise CommandError("No owner account exists yet. Run `python manage.py create_owner` first.")

        password = options["password"] or ""
        if not password:
            password = getpass.getpass(f"New password for '{owner.username}': ")
            confirm = getpass.getpass("Confirm new password: ")
            if password != confirm:
                raise CommandError("Passwords do not match.")

        try:
            validate_password(password, owner)
        except ValidationError as exc:
            raise CommandError("; ".join(exc.messages))

        owner.set_password(password)
        owner.save(update_fields=["password"])
        self.stdout.write(self.style.SUCCESS(f"Password updated successfully for '{owner.username}'."))
