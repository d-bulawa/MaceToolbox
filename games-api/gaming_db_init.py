"""
gaming_db_init.py
Create and migrate the games.db schema.
Safe to re-run at any time — all operations are idempotent.

Usage:
  python3 gaming_db_init.py
"""

import contextlib
import io

from gaming_utils import db_connect, DB_PATH

DB = DB_PATH

# Columns added after the initial CREATE TABLE (migration history)
MIGRATIONS = [
    ("cover_image_id", "TEXT"),
    ("summary",        "TEXT"),
    ("age_rating",     "TEXT"),
    ("genres",         "TEXT"),
    ("themes",         "TEXT"),
    ("rating",         "REAL DEFAULT 0"),
    ("release_date",   "TEXT"),
    ("category",       "TEXT"),
    ("edited",         "INTEGER"),           # 1 = hand-edited row, never touched by enrichment
    ("kind",           "TEXT DEFAULT 'game'"),  # game | asset (FAB) | dlc | extra | app
    ("kind_detail",    "TEXT"),              # e.g. "Unreal Engine plugin" for FAB assets
    ("image_url",      "TEXT"),              # store box art (Epic/GOG/Amazon), cover fallback
    ("igdb_id",        "INTEGER"),           # matched IGDB game (0 = looked up, no match)
    ("igdb_parent",    "INTEGER"),           # its version_parent (editions group with the base game)
    ("igdb_checked_at", "TEXT"),             # last IGDB lookup, so misses aren't retried every sync
]

INDEXES = [
    "CREATE INDEX IF NOT EXISTS idx_platform ON games(platform)",
    "CREATE INDEX IF NOT EXISTS idx_category ON games(category)",
    "CREATE INDEX IF NOT EXISTS idx_source   ON games(source)",
    "CREATE INDEX IF NOT EXISTS idx_genres   ON games(genres)",
    "CREATE INDEX IF NOT EXISTS idx_kind     ON games(kind)",
]


def create_table(conn) -> None:
    conn.execute("""
        CREATE TABLE IF NOT EXISTS games (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            source         TEXT NOT NULL,
            external_id    TEXT,
            title          TEXT NOT NULL,
            platform       TEXT NOT NULL,
            playtime_hours REAL DEFAULT 0,
            last_played    TEXT,
            created_at     TEXT DEFAULT (datetime('now')),
            updated_at     TEXT DEFAULT (datetime('now')),
            UNIQUE(source, title, platform)
        )
    """)
    conn.commit()


def create_play_sessions(conn) -> None:
    # Reports of Dennis' own games (gaming_own_games.py): one row per game and session.
    conn.execute("""
        CREATE TABLE IF NOT EXISTS play_sessions (
            game    TEXT NOT NULL,
            id      TEXT NOT NULL,
            started TEXT NOT NULL,
            last    TEXT NOT NULL,
            seconds INTEGER NOT NULL,
            PRIMARY KEY (game, id)
        )
    """)
    conn.commit()


def run_migrations(conn) -> None:
    for col, typedef in MIGRATIONS:
        try:
            conn.execute(f"ALTER TABLE games ADD COLUMN {col} {typedef}")
            conn.commit()
            print(f"  + Column '{col}' added.")
        except Exception:
            pass  # already exists — safe to ignore


def create_indexes(conn) -> None:
    for sql in INDEXES:
        conn.execute(sql)
    conn.commit()


def backfill(conn) -> None:
    # Derive category from platform for any rows that are missing it
    conn.execute("""
        UPDATE games SET category = CASE
            WHEN platform IN ('PS4','PS5','Switch','Xbox','Xbox360') THEN 'Console'
            ELSE 'PC'
        END
        WHERE category IS NULL
    """)

    # Normalize legacy platform labels written by earlier script versions
    conn.execute("UPDATE games SET platform = 'Steam' WHERE source = 'steam' AND platform = 'PC'")
    conn.execute("UPDATE games SET platform = 'PS4'   WHERE source = 'psn'   AND platform IN ('', 'UNKNOWN', 'psn')")

    conn.execute("UPDATE games SET kind = 'game' WHERE kind IS NULL")

    # PSN trophy-list entries ("X Trophies", "X Trophy Set") imported before
    # gaming_db_import.py skipped them — they're not games.
    conn.execute("""
        DELETE FROM games WHERE source = 'psn' AND (edited IS NULL OR edited = 0)
          AND (title LIKE '% Trophies' OR title LIKE '% Trophy Set')
    """)

    conn.commit()


def ensure() -> None:
    """The full schema, without a word (gaming_own_games.save_play, before the first sync)."""
    with db_connect(DB) as conn:
        if conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'play_sessions'").fetchone():
            return
    with contextlib.redirect_stdout(io.StringIO()):
        main()


def main() -> None:
    with db_connect(DB) as conn:
        create_table(conn)
        run_migrations(conn)
        create_indexes(conn)
        backfill(conn)
        create_play_sessions(conn)   # last: ensure() takes it as the sign that everything is there

        row = conn.execute("SELECT COUNT(*), COALESCE(SUM(playtime_hours), 0) FROM games").fetchone()
        print(f"games.db ready — {row[0]} games, {round(row[1], 1)}h total.")


if __name__ == "__main__":
    main()