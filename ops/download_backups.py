"""Download encrypted snapshots using a dedicated read-only SFTP identity.

No root password, CapRover token, or encryption key is used by this task.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path, PurePosixPath

import paramiko

PATTERN = re.compile(r"^crono-\d{8}T\d{6}Z-[a-f0-9]{8}\.crono\.enc$")
ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        while block := stream.read(1024 * 1024):
            result.update(block)
    return result.hexdigest()


def atomic_json(path, document):
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    try:
        with temporary.open("x", encoding="utf-8") as output:
            json.dump(document, output, ensure_ascii=False, indent=2)
            output.flush()
            os.fsync(output.fileno())
        temporary.replace(path)
    finally:
        if temporary.exists():
            temporary.unlink()


def download(config_path):
    config = json.loads(config_path.read_text(encoding="utf-8-sig"))
    if config["username"] != "crono-backup" or config.get("remote_directory") != "/backups":
        raise ValueError("Use the dedicated read-only Crono backup account")
    key_path, hosts = Path(config["private_key"]), Path(config["known_hosts"])
    destination = Path(config["destination"]).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    index_path = destination / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {}
    retention_days = int(config.get("retention_days", 30))
    if not 7 <= retention_days <= 3650:
        raise ValueError("Local backup retention must be between 7 and 3650 days")
    client = paramiko.SSHClient()
    client.load_host_keys(str(hosts))
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    copied = skipped = 0
    try:
        key = paramiko.Ed25519Key.from_private_key_file(str(key_path))
        client.connect(
            config["host"],
            port=int(config.get("port", 22)),
            username="crono-backup",
            pkey=key,
            look_for_keys=False,
            allow_agent=False,
            timeout=20,
            banner_timeout=20,
            auth_timeout=20,
        )
        client.get_transport().set_keepalive(30)
        with client.open_sftp() as sftp:
            entries = sorted(sftp.listdir_attr("/backups"), key=lambda entry: entry.filename)
            snapshots = [
                entry
                for entry in entries
                if PATTERN.fullmatch(entry.filename) and stat.S_ISREG(entry.st_mode)
            ]
            if not snapshots:
                raise RuntimeError("No complete encrypted backup is available in the server export")
            for entry in snapshots:
                target = destination / entry.filename
                previous = index.get(entry.filename)
                if target.exists():
                    if (
                        target.is_symlink()
                        or not target.is_file()
                        or target.stat().st_size != entry.st_size
                    ):
                        raise RuntimeError(
                            "Existing local snapshot differs; no file was overwritten"
                        )
                    checksum = digest(target)
                    if previous and previous["sha256"] != checksum:
                        raise RuntimeError("Existing local snapshot failed its integrity check")
                    index[entry.filename] = {"size_bytes": entry.st_size, "sha256": checksum}
                    skipped += 1
                    continue
                if entry.st_size < 100 or entry.st_size > 10 * 1024**3:
                    raise RuntimeError("Unexpected snapshot size")
                if shutil.disk_usage(destination).free < entry.st_size + 200 * 1024**2:
                    raise RuntimeError("Insufficient free disk space for a safe download")
                temporary = destination / ("." + entry.filename + "." + uuid.uuid4().hex + ".part")
                remote = str(PurePosixPath("/backups") / entry.filename)
                try:
                    with temporary.open("xb") as output:
                        received = sftp.getfo(remote, output)
                        output.flush()
                        os.fsync(output.fileno())
                    if received != entry.st_size or temporary.stat().st_size != entry.st_size:
                        raise RuntimeError("Incomplete encrypted backup download")
                    checksum = digest(temporary)
                    # Windows rename refuses to replace an existing target.
                    temporary.rename(target)
                    index[entry.filename] = {"size_bytes": received, "sha256": checksum}
                    copied += 1
                finally:
                    if temporary.exists():
                        temporary.unlink()
    finally:
        client.close()
    removed = 0
    newest = max((name for name in index if PATTERN.fullmatch(name)), default=None)
    cutoff = datetime.now(UTC) - timedelta(days=retention_days)
    for name, metadata in list(index.items()):
        if name == newest or not PATTERN.fullmatch(name):
            continue
        try:
            created = datetime.strptime(name[6:22], "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
        except ValueError:
            continue
        if created >= cutoff:
            continue
        archived = destination / name
        if (
            archived.is_file()
            and not archived.is_symlink()
            and digest(archived) == metadata["sha256"]
        ):
            archived.unlink()
            del index[name]
            removed += 1
    atomic_json(index_path, index)
    result = {
        "status": "ok",
        "checked_at": datetime.now(UTC).isoformat(),
        "copied": copied,
        "already_saved": skipped,
        "local_snapshots": len(index),
        "expired_copies_removed": removed,
        "retention_days": retention_days,
    }
    atomic_json(destination / "last-run.json", result)
    if sys.stdout:
        print(json.dumps(result, ensure_ascii=False))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--config", type=Path, default=ROOT / ".private" / "offsite-backup-config.json"
    )
    args = parser.parse_args()
    try:
        download(args.config.resolve())
    except Exception as exc:
        if sys.stderr:
            print(f"Backup copy failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        try:
            config = json.loads(args.config.read_text(encoding="utf-8-sig"))
            destination = Path(config["destination"]).resolve()
            if destination.is_dir():
                failure = {
                    "status": "error",
                    "checked_at": datetime.now(UTC).isoformat(),
                    "error": f"{type(exc).__name__}: {exc}",
                }
                atomic_json(destination / "last-run.json", failure)
                atomic_json(destination / "last-error.json", failure)
        except (OSError, ValueError, KeyError):
            pass
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
