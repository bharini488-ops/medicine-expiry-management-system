"""Optional local helper to auto-start portable MySQL when running local Django commands."""
import os
import socket
import subprocess
import time
from pathlib import Path


def _is_port_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.5):
            return True
    except OSError:
        return False


def ensure_local_mysql_running(base_dir: Path) -> None:
    """
    If DB_HOST is local and port 3306 is closed, auto-start the portable MySQL instance
    at D:/mysql-8.0 (if installed there) so Django never fails with MySQL error 10061.
    """
    if os.environ.get("RUN_MAIN") == "true":
        return

    env_file = base_dir / ".env"
    if env_file.exists():
        for raw_line in env_file.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))

    db_engine = os.environ.get("DB_ENGINE", "").strip().lower()
    if db_engine == "sqlite" or (not db_engine and not os.environ.get("DB_PASSWORD")):
        return

    db_host = os.environ.get("DB_HOST", "127.0.0.1").strip()
    try:
        db_port = int(os.environ.get("DB_PORT", "3306"))
    except ValueError:
        db_port = 3306

    if db_host not in ("127.0.0.1", "localhost") or _is_port_open(db_host, db_port):
        return

    portable_dir = os.environ.get("PORTABLE_MYSQL_DIR", "").strip()
    if not portable_dir:
        return

    mysqld_exe = Path(portable_dir) / "mysql-8.0.46-winx64" / "bin" / "mysqld.exe"
    my_ini = Path(portable_dir) / "my.ini"
    if not (mysqld_exe.exists() and my_ini.exists()):
        return

    print("Portable MySQL is stopped. Starting MySQL 8.0.46 on 127.0.0.1:3306...")
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    subprocess.Popen(
        [str(mysqld_exe), f"--defaults-file={my_ini}"],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=flags,
    )

    for _ in range(30):
        if _is_port_open(db_host, db_port):
            print("MySQL 8.0.46 is ready on 127.0.0.1:3306.")
            return
        time.sleep(0.5)

    print("Warning: Timed out waiting for portable MySQL on 127.0.0.1:3306.")
