"""Run an encrypted portable backup using the application's database settings."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from integration import router  # noqa: F401 - Register all application tables.
from integration.backup import create_backup

if __name__ == "__main__":
    print(json.dumps(create_backup(), ensure_ascii=False))
