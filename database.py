"""Persistencia ligera en SQLite para el historial de las últimas 8 monedas consultadas."""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

DEFAULT_DB_PATH = Path(
    os.getenv("CRYPTOFARO_DB_PATH", str(Path(__file__).resolve().parent / "criptofaro.db"))
)
MAX_HISTORY_ITEMS = 8


def _connect(db_path: Path = DEFAULT_DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Path = DEFAULT_DB_PATH) -> None:
    """Crea la tabla de historial reciente si aún no existe."""
    with _connect(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS recent_queries (
                coin_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                symbol TEXT NOT NULL,
                image TEXT DEFAULT '',
                risk_color TEXT NOT NULL,
                risk_percentage INTEGER NOT NULL,
                price_usd REAL,
                last_queried_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def record_coin_query(
    coin_id: str,
    name: str,
    symbol: str,
    risk_color: str,
    risk_percentage: int,
    price_usd: Optional[float] = None,
    image: str = "",
    db_path: Path = DEFAULT_DB_PATH,
) -> None:
    """Guarda o actualiza una moneda consultada y mantiene solo las 8 más recientes."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO recent_queries (
                coin_id, name, symbol, image, risk_color, risk_percentage, price_usd, last_queried_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(coin_id) DO UPDATE SET
                name = excluded.name,
                symbol = excluded.symbol,
                image = excluded.image,
                risk_color = excluded.risk_color,
                risk_percentage = excluded.risk_percentage,
                price_usd = excluded.price_usd,
                last_queried_at = excluded.last_queried_at
            """,
            (
                coin_id.strip().lower(),
                name,
                symbol.upper(),
                image or "",
                risk_color,
                int(risk_percentage),
                price_usd,
                now_iso,
            ),
        )
        conn.execute(
            """
            DELETE FROM recent_queries
            WHERE coin_id NOT IN (
                SELECT coin_id
                FROM recent_queries
                ORDER BY last_queried_at DESC
                LIMIT ?
            )
            """,
            (MAX_HISTORY_ITEMS,),
        )
        conn.commit()


def get_recent_history(
    limit: int = MAX_HISTORY_ITEMS,
    db_path: Path = DEFAULT_DB_PATH,
) -> list[dict[str, Any]]:
    """Devuelve las últimas monedas únicas consultadas, ordenadas de más reciente a más antigua."""
    safe_limit = max(1, min(limit, MAX_HISTORY_ITEMS))
    with _connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT coin_id, name, symbol, image, risk_color, risk_percentage, price_usd, last_queried_at
            FROM recent_queries
            ORDER BY last_queried_at DESC
            LIMIT ?
            """,
            (safe_limit,),
        ).fetchall()

    return [
        {
            "coin_id": row["coin_id"],
            "name": row["name"],
            "symbol": row["symbol"],
            "image": row["image"],
            "risk_color": row["risk_color"],
            "risk_percentage": row["risk_percentage"],
            "price_usd": row["price_usd"],
            "last_queried_at": row["last_queried_at"],
        }
        for row in rows
    ]
