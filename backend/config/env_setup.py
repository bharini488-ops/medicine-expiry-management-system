"""Helper to auto-create a local development backend/.env file on fresh checkouts."""
import os
import secrets
from pathlib import Path


def ensure_local_env(base_dir: Path, *, db_engine: str = "sqlite") -> bool:
    """
    Create backend/.env with safe local development defaults if missing and no
    DJANGO_SECRET_KEY is provided in the process environment.

    Returns True if a new .env file was written, False otherwise.
    """
    env_path = base_dir / ".env"
    if env_path.exists() or os.environ.get("DJANGO_SECRET_KEY"):
        return False

    explicit_debug = os.environ.get("DJANGO_DEBUG", "").strip().lower()
    if explicit_debug in ("0", "false", "no", "off"):
        return False

    secret_key = secrets.token_urlsafe(50)
    content = (
        "# Auto-generated local development configuration\n"
        f"DJANGO_SECRET_KEY={secret_key}\n"
        "DJANGO_DEBUG=True\n"
        "DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1\n"
        "TIME_ZONE=Asia/Kolkata\n"
        "\n"
        "# Database Configuration ('sqlite' works out-of-the-box; switch to 'mysql' for MySQL 8.0)\n"
        f"DB_ENGINE={db_engine}\n"
        "SQLITE_DB_NAME=db.sqlite3\n"
        "DB_NAME=pharmacy_inventory_db\n"
        "DB_USER=root\n"
        "DB_PASSWORD=\n"
        "DB_HOST=127.0.0.1\n"
        "DB_PORT=3306\n"
        "\n"
        "# CORS & Frontend Origins\n"
        "CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000\n"
        "CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000\n"
        "FRONTEND_URL=http://localhost:5173\n"
        "\n"
        "# Email (Console backend prints password-reset OTP codes in the backend terminal)\n"
        "EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend\n"
        "DEFAULT_FROM_EMAIL=noreply@medvaultrx.local\n"
    )
    env_path.write_text(content, encoding="utf-8")
    return True
