"""Restore a portable encrypted backup into an isolated, stopped application.

Never run against a live race database. Default operation requires empty tables;
--replace explicitly clears application tables inside the restore transaction.
"""

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import delete, func, insert, select

from integration import router
from integration.backup import schema_hash
from server.database import Base, engine


def restore(path: Path, replace: bool = False) -> dict:
    key = os.environ.get("BACKUP_ENCRYPTION_KEY", "")
    if not key:
        raise ValueError("Configure BACKUP_ENCRYPTION_KEY da cópia original.")
    try:
        payload = json.loads(Fernet(key.encode()).decrypt(path.read_bytes()))
    except (InvalidToken, ValueError, json.JSONDecodeError) as exc:
        raise ValueError(
            "Chave incorreta ou backup inválido; nenhum dado foi alterado."
        ) from exc
    if (
        payload.get("format") != "personalcrono.backup"
        or payload.get("version") != 1
        or not isinstance(payload.get("tables"), dict)
    ):
        raise ValueError("Formato de backup não suportado.")
    if payload.get("schema_hash") != schema_hash():
        raise ValueError(
            "Estrutura do banco incompatível. Use a mesma versão da aplicação que gerou o backup."
        )
    tables = payload["tables"]
    registered = {table.name: table for table in Base.metadata.sorted_tables}
    if set(tables) - set(registered):
        raise ValueError(
            "O backup possui tabelas desconhecidas. Use a mesma versão da aplicação."
        )
    for name, rows in tables.items():
        columns = {column.name for column in registered[name].columns}
        if not isinstance(rows, list) or any(
            not isinstance(row, dict) or set(row) - columns for row in rows
        ):
            raise ValueError(f"Tabela inválida: {name}")
    Base.metadata.create_all(engine)
    counts = {}
    with engine.begin() as connection:
        if not replace:
            for table in Base.metadata.sorted_tables:
                if connection.scalar(select(func.count()).select_from(table)):
                    raise ValueError(
                        "O destino não está vazio. Use um banco novo; --replace apaga os dados existentes."
                    )
        else:
            for table in reversed(Base.metadata.sorted_tables):
                connection.execute(delete(table))
        for table in Base.metadata.sorted_tables:
            if table.name == "sessions":
                continue
            rows = tables.get(table.name, [])
            if rows:
                connection.execute(insert(table), rows)
            counts[table.name] = len(rows)
        # Collection is deliberately paused until an operator checks restored state.
        connection.execute(router.Connector.__table__.update().values(enabled=False))
    return {
        "restored_at_source": payload["created_at"],
        "rows": counts,
        "sessions": "invalidated",
        "connectors": "paused",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Apagar dados existentes, dentro da mesma transação de restauração",
    )
    args = parser.parse_args()
    try:
        print(
            json.dumps(restore(args.file, args.replace), ensure_ascii=False, indent=2)
        )
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)
