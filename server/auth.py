# FastAPI dependency markers are intentionally constructed at import time.
# ruff: noqa: B008
import hashlib
import hmac
import os
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session as DBSession

from .database import get_db
from .models import Session, User

COOKIE = "crono_session"


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()
    return f"scrypt${salt}${digest}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        kind, salt, digest = encoded.split("$")
        if kind != "scrypt":
            return False
        actual = hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1
        ).hex()
        return hmac.compare_digest(actual, digest)
    except (ValueError, TypeError):
        return False


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def session_expiry():
    return (datetime.now(UTC) + timedelta(hours=int(os.getenv("SESSION_HOURS", "12")))).isoformat()


def current_user(request: Request, db: DBSession = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE)
    session = db.get(Session, token_hash(token)) if token else None
    if not session or session.expires_at < datetime.now(UTC).isoformat():
        raise HTTPException(401, "Entre na sua conta para continuar")
    user = db.get(User, session.user_id)
    if not user or not user.active:
        raise HTTPException(401, "Conta desativada")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "super_admin":
        raise HTTPException(403, "Acesso exclusivo do super admin")
    return user
