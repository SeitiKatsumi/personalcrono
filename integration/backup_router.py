"""Super-admin-only encrypted backup download and status."""

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from server.auth import require_admin
from server.database import get_db
from server.models import User
from server.services import audit

from .backup import PATTERN, backup_dir, create_backup, files, status

router = APIRouter(prefix="/api/backups", tags=["Backups"])


@router.get("")
def list_backups(user: User = Depends(require_admin)):
    return files()


@router.get("/status")
def backup_status(user: User = Depends(require_admin)):
    return status()


@router.post("")
def manual_backup(db: Session = Depends(get_db), user: User = Depends(require_admin)):
    try:
        result = create_backup()
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            503, "Falha ao criar backup; confira o estado do armazenamento e do banco."
        ) from exc
    audit(db, user, "backup.create", detail={"name": result["name"]})
    db.commit()
    return result


@router.get("/{filename}")
def download_backup(
    filename: str, db: Session = Depends(get_db), user: User = Depends(require_admin)
):
    directory = backup_dir()
    if not PATTERN.fullmatch(filename):
        raise HTTPException(404, "Backup não encontrado")
    path = directory / filename
    if not path.is_file() or path.is_symlink() or path.resolve().parent != directory:
        raise HTTPException(404, "Backup não encontrado")
    audit(db, user, "backup.download", detail={"name": filename})
    db.commit()
    return FileResponse(
        path,
        media_type="application/octet-stream",
        filename=filename,
        headers={"Cache-Control": "no-store"},
    )
