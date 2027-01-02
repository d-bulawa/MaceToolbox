"""
gaming_links.py
Links Dennis adds to a game in Mace Games (guides, interactive maps). Table game_links in games.db:
they exist only there, no sync touches them.

`game` is the store title the link was added under. The tool shows a link on every game that carries
this title (a merged game has one title per store), the same rule as for its favorites.
"""

import uuid
from datetime import datetime, timezone
from urllib.parse import urlsplit

from gaming_utils import db_connect, DB_PATH

MAX_URL, MAX_TEXT, MAX_LINKS = 2000, 300, 20000
FIELDS = "id, game, url, label"


def _connect():
    conn = db_connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS game_links (
            id      TEXT PRIMARY KEY,
            game    TEXT NOT NULL,
            url     TEXT NOT NULL,
            label   TEXT NOT NULL DEFAULT '',
            created TEXT NOT NULL
        )
    """)
    return conn


def _run(fn):
    conn = _connect()
    try:
        with conn:
            return fn(conn)
    finally:
        conn.close()


def all_links() -> list[dict]:
    """Every link, oldest first."""
    return _run(lambda c: [dict(r) for r in c.execute(f"SELECT {FIELDS} FROM game_links ORDER BY created, rowid")])


def _text(payload: dict, key: str, limit: int) -> str:
    v = payload.get(key)
    if v is None:
        return ""
    if not isinstance(v, str) or len(v) > limit:
        raise ValueError(f"{key} is not a text of at most {limit} characters")
    return v.strip()


def clean_url(url: str) -> str:
    """Only complete http(s) addresses without a sign-in in them: the tool turns them into a link."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or "@" in parts.netloc \
            or any(c.isspace() or ord(c) < 32 for c in url):
        raise ValueError("url is not a web address")
    return url


def save(payload) -> dict:
    """Add a link ({game, url, label}) or change one ({id, url, label}). KeyError: unknown id."""
    if not isinstance(payload, dict):
        raise ValueError("Expected {game, url, label}")
    url, label = clean_url(_text(payload, "url", MAX_URL)), _text(payload, "label", MAX_TEXT)
    link_id, game = _text(payload, "id", 64), _text(payload, "game", MAX_TEXT)
    if not link_id and not game:
        raise ValueError("game is missing")

    def write(c):
        if link_id:
            if not c.execute("UPDATE game_links SET url = ?, label = ? WHERE id = ?", (url, label, link_id)).rowcount:
                raise KeyError(link_id)
        elif c.execute("SELECT COUNT(*) FROM game_links").fetchone()[0] >= MAX_LINKS:
            raise ValueError("Too many links")
        new_id = link_id or uuid.uuid4().hex
        if not link_id:
            c.execute("INSERT INTO game_links (id, game, url, label, created) VALUES (?, ?, ?, ?, ?)",
                      (new_id, game, url, label, datetime.now(timezone.utc).isoformat()))
        return dict(c.execute(f"SELECT {FIELDS} FROM game_links WHERE id = ?", (new_id,)).fetchone())
    return _run(write)


def delete(link_id: str) -> None:
    """Gone is gone: deleting a link twice is no error."""
    _run(lambda c: c.execute("DELETE FROM game_links WHERE id = ?", (link_id,)))
