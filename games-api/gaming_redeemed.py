"""
gaming_redeemed.py
Free games Dennis has marked as redeemed in Mace Games. Table free_redeemed in games.db: the marks exist only
there and stay when a store takes the offer down, so a game that is given away again is still marked.
"""

import contextlib
from datetime import datetime, timezone

from gaming_utils import db_connect, DB_PATH


@contextlib.contextmanager
def _db():
    conn = db_connect(DB_PATH)
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS free_redeemed (
                id      TEXT PRIMARY KEY,
                store   TEXT,
                title   TEXT,
                created TEXT NOT NULL
            )
        """)
        with conn:
            yield conn
    finally:
        conn.close()


def among(items: list[dict]) -> list[str]:
    """The ids of these free games that are marked."""
    with _db() as conn:
        marked = {r["id"] for r in conn.execute("SELECT id FROM free_redeemed")}
    return [i["id"] for i in items if i.get("id") in marked]


def mark(payload, items: list[dict]) -> dict:
    """{id, redeemed: true|false}. KeyError: not one of the current free games. ValueError: unusable."""
    if not isinstance(payload, dict) or not isinstance(payload.get("id"), str) or not isinstance(payload.get("redeemed"), bool):
        raise ValueError("Expected {id, redeemed}")
    item_id, on = payload["id"], payload["redeemed"]
    item = next((i for i in items if i.get("id") == item_id), None)
    if on and item is None:
        raise KeyError(item_id)
    with _db() as conn:
        if on:
            conn.execute("INSERT OR IGNORE INTO free_redeemed (id, store, title, created) VALUES (?, ?, ?, ?)",
                         (item_id, item.get("store"), item.get("title"), datetime.now(timezone.utc).isoformat()))
        else:
            conn.execute("DELETE FROM free_redeemed WHERE id = ?", (item_id,))
    return {"id": item_id, "redeemed": on}
