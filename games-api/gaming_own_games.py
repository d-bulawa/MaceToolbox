"""
gaming_own_games.py
Dennis' own games (Decks, ...), which no store knows. Two parts:

  own_games.json       {id: metadata}: what a new entry starts with. import_own() creates the row in games once
                       (source "mace", external_id = id, edited = 1, so the IGDB step never touches it).
                       After that the row is a hand-kept one: changes are made in games.db and stay.
  table play_sessions  what the games report through POST /api/play, one row per game and session.
                       playtime_hours and last_played of the games row are always worked out from it.

A session is reported again and again while it runs, with its total so far. The largest value counts,
so a report that arrives twice or late changes nothing.
"""

import json
import os
import re
from datetime import datetime, timedelta, timezone

import gaming_db_init
from gaming_utils import db_connect, upsert_game, DB_PATH

OWN_GAMES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "own_games.json")
SOURCE = "mace"
META = ("summary", "genres", "themes", "age_rating", "release_date", "image_url")
MAX_SESSIONS = 500
_ID = re.compile(r"^[A-Za-z0-9-]{8,64}$")


def load() -> dict:
    with open(OWN_GAMES_FILE, encoding="utf-8") as f:
        return json.load(f)


def _entry(cur, game_id: str, g: dict) -> dict:
    """Create the games row if it is missing, then set its playtime. Returns the two playtime fields."""
    seconds, last = cur.execute(
        "SELECT COALESCE(SUM(seconds), 0), MAX(last) FROM play_sessions WHERE game = ?", (game_id,)).fetchone()
    played = {"playtime_hours": round(seconds / 3600, 2), "last_played": last}
    where = {"source": SOURCE, "id": game_id}
    if not cur.execute("SELECT 1 FROM games WHERE source = :source AND external_id = :id", where).fetchone():
        upsert_game(cur, {"source": SOURCE, "external_id": game_id, "title": g["title"], "platform": g["platform"],
                          "category": g["category"], **played})
        cur.execute(f"UPDATE games SET edited = 1, {', '.join(f'{k} = :{k}' for k in META)} "
                    "WHERE source = :source AND external_id = :id", {**{k: g.get(k) for k in META}, **where})
    cur.execute("UPDATE games SET playtime_hours = :playtime_hours, last_played = :last_played, updated_at = :now "
                "WHERE source = :source AND external_id = :id",
                {**played, **where, "now": datetime.now(timezone.utc).isoformat()})
    return played


def import_own() -> None:
    games = load()
    with db_connect(DB_PATH) as conn:
        cur = conn.cursor()
        for game_id, g in games.items():
            _entry(cur, game_id, g)
        conn.commit()
    print(f"Own games: {len(games)} entries processed.")


def _time(value) -> datetime:
    t = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if t.tzinfo is None:
        raise ValueError("time without zone")
    return t.astimezone(timezone.utc)


def clean_session(s, now: datetime) -> tuple | None:
    """(id, started, last, seconds), or None if unusable. Never more seconds than the session lasted."""
    try:
        sid, seconds = s["id"], s["seconds"]
        started, last = _time(s["started"]), _time(s["last"])
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
        return None
    if not isinstance(sid, str) or not _ID.match(sid) or isinstance(seconds, bool) or not isinstance(seconds, (int, float)):
        return None
    if not 0 < seconds < 1e9 or last < started:
        return None
    if last > now:   # the device's clock is ahead: move the session, keep its length
        started, last = started - (last - now), now
    seconds = min(int(seconds), int((last - started) / timedelta(seconds=1)) + 1)
    return sid, started.isoformat(timespec="seconds"), last.isoformat(timespec="seconds"), seconds


def save_play(payload) -> dict:
    """Store reported sessions. KeyError: unknown game, ValueError: unusable report."""
    if not isinstance(payload, dict) or not isinstance(payload.get("game"), str) or not isinstance(payload.get("sessions"), list):
        raise ValueError("Expected {game, sessions: [{id, started, last, seconds}]}")
    if len(payload["sessions"]) > MAX_SESSIONS:
        raise ValueError(f"At most {MAX_SESSIONS} sessions at once")
    game_id = payload["game"]
    game = load()[game_id]
    now = datetime.now(timezone.utc)
    rows = [r for r in (clean_session(s, now) for s in payload["sessions"]) if r]
    gaming_db_init.ensure()   # the first report may arrive before the first sync
    with db_connect(DB_PATH) as conn:
        cur = conn.cursor()
        cur.executemany(
            """INSERT INTO play_sessions (game, id, started, last, seconds) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(game, id) DO UPDATE SET
                   started = MIN(started, excluded.started),
                   last    = MAX(last, excluded.last),
                   seconds = MAX(seconds, excluded.seconds)""",
            [(game_id, *r) for r in rows])
        played = _entry(cur, game_id, game)
        conn.commit()
    return {"saved": len(rows), "rejected": len(payload["sessions"]) - len(rows), **played}
