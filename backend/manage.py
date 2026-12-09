#!/usr/bin/env python
"""Django's command-line utility for administrative tasks."""
import os
import sys
from pathlib import Path

DB_COMMANDS = {
    "runserver",
    "migrate",
    "makemigrations",
    "test",
    "create_owner",
    "ensure_owner",
    "reset_owner_password",
    "check_expiry_alerts",
    "seed_demo_data",
    "shell",
    "dbshell",
}


def main():
    """Run administrative tasks."""
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    if len(sys.argv) >= 2 and sys.argv[1] in DB_COMMANDS:
        from config.mysql_bootstrap import ensure_local_mysql_running

        ensure_local_mysql_running(Path(__file__).resolve().parent)

    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Are you sure it's installed and "
            "available on your PYTHONPATH environment variable? Did you "
            "forget to activate a virtual environment?"
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
