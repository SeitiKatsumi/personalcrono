"""The shipped FastAPI app must start and stop its mandatory background jobs."""

import os
import subprocess
import sys
from pathlib import Path

from cryptography.fernet import Fernet


def test_standalone_lifespan_and_first_encrypted_backup(tmp_path):
    environment = {
        **os.environ,
        "DATABASE_URL": "sqlite:///" + str(tmp_path / "app.db"),
        "ADMIN_EMAIL": "admin@example.com",
        "ADMIN_PASSWORD": "standalone-startup-test-2027",
        "SECRET_KEY": Fernet.generate_key().decode(),
        "BACKUP_ENCRYPTION_KEY": Fernet.generate_key().decode(),
        "BACKUP_DIR": str(tmp_path / "backups"),
        "COOKIE_SECURE": "false",
    }
    script = """
import time
from fastapi.testclient import TestClient
from server.main import app
with TestClient(app) as client:
    assert client.get('/api/health').status_code == 200
    assert client.post('/api/auth/login', json={'email':'admin@example.com','password':'standalone-startup-test-2027'}).status_code == 200
    assert client.get('/api/backups/status').json()['configured'] is True
    assert client.get('/api/events').json() == []
    assert client.get('/api/backups/not-a-backup').status_code == 404
    for _ in range(50):
        status = client.get('/api/backups/status').json()
        if status['count']:
            break
        time.sleep(0.05)
    assert status['count'] == 1, status
    assert status['last_error'] is None
print('startup=ok health=ok login=ok encrypted_backup=ok shutdown=ok')
"""
    result = subprocess.run(
        [sys.executable, "-c", script],
        env=environment,
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    assert "encrypted_backup=ok" in result.stdout
    assert len(list((tmp_path / "backups").glob("*.crono.enc"))) == 1
    assert not list((tmp_path / "backups").glob("*.tmp"))
