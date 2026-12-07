"""Scheduled Django management command for periodic expiry and stock alert generation."""
from django.core.management.base import BaseCommand

from alerts.services import sync_alerts_and_notifications


class Command(BaseCommand):
    help = "Evaluate all medicine batches and stock levels to generate expiry and low-stock alerts."

    def add_arguments(self, parser):
        parser.add_argument(
            "--send-emails",
            action="store_true",
            help="Send digest emails if SMTP alerts are enabled in SystemSettings.",
        )

    def handle(self, *args, **options):
        result = sync_alerts_and_notifications(send_emails=options["send_emails"])
        self.stdout.write(
            self.style.SUCCESS(
                f"Alert sync completed ({result['checked_on']}): "
                f"created={result['created']}, resolved={result['resolved']}, emailed={result['emailed']}"
            )
        )
