"""Export only complete encrypted Crono snapshots to its read-only SFTP jail.

Installed on the server by the project administrator. This script never changes
the application volume or its permissions.
"""

import fcntl
import os
import re
import stat
from pathlib import Path

SOURCE = Path("/var/lib/docker/volumes/personalcrono-backups/_data/backups")
JAIL = Path("/srv/personalcrono-backup")
DESTINATION = JAIL / "backups"
PATTERN = re.compile(r"^crono-\d{8}T\d{6}Z-[a-f0-9]{8}\.crono\.enc$")


def export():
    if SOURCE.resolve() != SOURCE or JAIL.resolve() != JAIL:
        raise RuntimeError("Unexpected source or jail path")
    source_info = SOURCE.stat()
    if source_info.st_uid != 10001 or not stat.S_ISDIR(source_info.st_mode):
        raise RuntimeError("Unexpected application backup owner or directory")
    for directory in (JAIL, DESTINATION):
        info = directory.lstat()
        if (
            not stat.S_ISDIR(info.st_mode)
            or info.st_uid != 0
            or stat.S_IMODE(info.st_mode) != 0o755
        ):
            raise RuntimeError("SFTP export directories must be root-owned 0755")
    copied = 0
    complete = set()
    for original in sorted(SOURCE.iterdir()):
        if not PATTERN.fullmatch(original.name):
            continue
        descriptor = os.open(original, os.O_RDONLY | os.O_NOFOLLOW)
        temporary = DESTINATION / ("." + original.name + ".tmp")
        target = DESTINATION / original.name
        try:
            info = os.fstat(descriptor)
            if (
                not stat.S_ISREG(info.st_mode)
                or info.st_uid != 10001
                or info.st_nlink != 1
                or info.st_size < 100
            ):
                raise RuntimeError("Unexpected snapshot file metadata")
            complete.add(original.name)
            if target.exists():
                saved = target.lstat()
                if (
                    not stat.S_ISREG(saved.st_mode)
                    or saved.st_uid != 0
                    or stat.S_IMODE(saved.st_mode) != 0o444
                    or saved.st_size != info.st_size
                ):
                    raise RuntimeError("Existing export has unexpected metadata")
                continue
            with os.fdopen(
                os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600),
                "wb",
            ) as output:
                while block := os.read(descriptor, 1024 * 1024):
                    output.write(block)
                output.flush()
                os.fsync(output.fileno())
                os.fchmod(output.fileno(), 0o444)
            if temporary.stat().st_size != info.st_size:
                raise RuntimeError("Snapshot size changed during export")
            temporary.rename(target)
            copied += 1
        finally:
            os.close(descriptor)
            if temporary.exists():
                temporary.unlink()
    # Mirror application retention without ever deleting an application snapshot.
    removed = 0
    for cached in DESTINATION.iterdir():
        if PATTERN.fullmatch(cached.name) and cached.name not in complete:
            info = cached.lstat()
            if stat.S_ISREG(info.st_mode) and info.st_uid == 0:
                cached.unlink()
                removed += 1
    print(
        f"Encrypted export complete: copied={copied} available={len(complete)} expired_exports={removed}"
    )


if __name__ == "__main__":
    with open("/run/crono-backup-export/export.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        export()
