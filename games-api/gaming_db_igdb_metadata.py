"""
Enrich games in games.db with IGDB metadata:
cover image, genres, themes, summary, release date, rating, USK age rating and
the IGDB id (used by gaming_db_export.py to merge one game across platforms).
Matching lives in gaming_utils.igdb_find_game(); manual fixes go in
<data>/overrides.yaml. Rows with edited=1 and FAB assets are never touched.

Runs automatically as a step of sync.py (enrich(), time-boxed by GAMES_IGDB_BUDGET):
new rows first, then rows matched before IGDB ids were stored, then misses
older than RETRY_DAYS.

  python3 gaming_db_igdb_metadata.py                     # all pending rows, no time limit
  python3 gaming_db_igdb_metadata.py --dry-run --force   # preview every re-match, write nothing
  python3 gaming_db_igdb_metadata.py --force             # re-match all non-edited rows
  python3 gaming_db_igdb_metadata.py --title "Grand Theft Auto VI" --dry-run
"""
import argparse
import sqlite3
import time
from datetime import datetime, timedelta, timezone

from gaming_utils import (
    db_connect, fmt_date, get_igdb_token, get_secret, igdb_find_game, igdb_get_game,
    igdb_post, load_overrides, DB_PATH,
)

DB = DB_PATH

GENRE_MAP = {
    2: "Point-and-click", 4: "Fighting",     5: "Shooter",    7: "Music",
    8: "Platform",        9: "Puzzle",       10: "Racing",    11: "RTS",
   12: "RPG",            13: "Simulator",   14: "Sport",     15: "Strategy",
   16: "Turn-based",     24: "Hack-and-slash", 25: "Beat-em-up", 26: "Quiz",
   30: "Pinball",        31: "Adventure",   32: "Indie",     33: "Arcade",
   34: "Visual Novel",   35: "Card & Board", 36: "MOBA",
}
THEME_MAP = {
    1: "Action",     17: "Fantasy",        18: "Science Fiction", 19: "Horror",
   20: "Thriller",   21: "Survival",       22: "Historical",      23: "Stealth",
   27: "Comedy",     28: "Business",       31: "Drama",           32: "Non-fiction",
   33: "Sandbox",    34: "Educational",    35: "Kids",            38: "Open world",
   39: "Warfare",    40: "Party",          41: "4X",              42: "Erotic",
   43: "Mystery",    44: "Romance",
}
# IGDB: organization=4 → USK; rating_category enum (confirmed from live API)
USK_MAP = {18: 0, 19: 6, 20: 12, 21: 16, 22: 18}

IGDB_RATE  = 0.26  # seconds between requests (IGDB: max 4 req/s)
RETRY_DAYS = 14    # retry titles IGDB didn't know (new releases get added later)

# Rows to look at, most important first:
#   0 = never looked up (new in the library)
#   1 = matched before igdb_id was stored (needed for cross-platform merging)
#   2 = earlier miss, due for a retry
PENDING_SQL = """
    SELECT id, title, platform,
           CASE WHEN igdb_checked_at IS NULL AND genres IS NULL THEN 0
                WHEN igdb_checked_at IS NULL THEN 1
                ELSE 2 END AS prio
    FROM games
    WHERE (edited IS NULL OR edited = 0)
      AND COALESCE(kind, 'game') NOT IN ('asset', 'app')
      AND (igdb_checked_at IS NULL OR (COALESCE(igdb_id, 0) = 0 AND igdb_checked_at < ?))
    ORDER BY prio, playtime_hours DESC
"""


def ensure_columns(conn: sqlite3.Connection) -> None:
    """Same migrations as gaming_db_init.py, so this script also runs stand-alone."""
    from gaming_db_init import run_migrations
    run_migrations(conn)


def usk_rating(age_rating_ids: list, client_id: str, token: str) -> int | None:
    if not age_rating_ids:
        return None
    ids = ",".join(str(int(i)) for i in age_rating_ids)
    ratings = igdb_post("age_ratings", f"fields organization, rating_category; where id = ({ids});",
                        client_id, token)
    time.sleep(IGDB_RATE)
    for ar in ratings:
        if ar.get("organization") == 4:
            return USK_MAP.get(ar.get("rating_category"))
    return None


def lookup(title: str, platform: str, overrides: dict, client_id: str, token: str) -> dict | None:
    """IGDB match for one row, honoring overrides (0 = never match)."""
    if title in overrides["igdb"]:
        oid = overrides["igdb"][title]
        return igdb_get_game(oid, client_id, token, rate=IGDB_RATE) if oid else None
    return igdb_find_game(title, platform, client_id, token, rate=IGDB_RATE)


def write_match(cur: sqlite3.Cursor, gid: int, data: dict | None, client_id: str, token: str,
                with_usk: bool = True) -> None:
    now = datetime.now(timezone.utc).isoformat()
    if not data:
        cur.execute("UPDATE games SET igdb_id = 0, igdb_checked_at = ? WHERE id = ?", (now, gid))
        return
    cover_id = data["cover"]["image_id"] if data.get("cover") else None
    rating   = (round(data["rating"] / 10, 1)
                if data.get("rating") and data.get("rating_count", 0) >= 5 else None)
    usk      = usk_rating(data.get("age_ratings") or [], client_id, token) if with_usk else None
    # The new match replaces the old cover/info (an earlier wrong match is the
    # usual reason a cover exists without any info).
    cur.execute(
        """
        UPDATE games SET
          cover_image_id  = COALESCE(?, cover_image_id),
          genres          = ?,
          themes          = ?,
          summary         = ?,
          release_date    = ?,
          rating          = COALESCE(?, rating),
          age_rating      = COALESCE(?, age_rating),
          igdb_id         = ?,
          igdb_parent     = ?,
          igdb_checked_at = ?
        WHERE id = ?
        """,
        (cover_id,
         ", ".join(GENRE_MAP.get(g, str(g)) for g in data.get("genres", [])) or None,
         ", ".join(THEME_MAP.get(t, str(t)) for t in data.get("themes", [])) or None,
         data.get("summary"),
         fmt_date(data.get("first_release_date")),
         rating, usk,
         data["id"], data.get("version_parent"),
         now, gid),
    )


def enrich(time_budget: float | None = None, force: bool = False, limit: int = 0,
           title: str | None = None, dry_run: bool = False) -> dict:
    """
    Look up pending rows on IGDB and store the result. Stops starting new
    lookups once `time_budget` seconds have passed (used by gaming_db_sync.py
    so the HA command_line sensor never hits its timeout).
    """
    started   = time.monotonic()
    client_id = get_secret("igdb_client_id")
    token     = get_igdb_token(client_id, get_secret("igdb_client_secret"))
    overrides = load_overrides()

    with db_connect(DB) as conn:
        ensure_columns(conn)
        cur = conn.cursor()
        if title:
            rows = cur.execute("SELECT id, title, platform, 0 FROM games WHERE title = ?", (title,)).fetchall()
        elif force:
            rows = cur.execute(
                "SELECT id, title, platform, 0 FROM games WHERE (edited IS NULL OR edited = 0) "
                "AND COALESCE(kind, 'game') NOT IN ('asset', 'app') ORDER BY playtime_hours DESC"
            ).fetchall()
        else:
            retry_before = (datetime.now(timezone.utc) - timedelta(days=RETRY_DAYS)).isoformat()
            rows = cur.execute(PENDING_SQL, (retry_before,)).fetchall()
            # Rows whose override in gaming_overrides.yaml differs from the stored match
            # go first, so editing the file takes effect on the next sync.
            pending_ids = {r[0] for r in rows}
            changed = [
                r for r in cur.execute(
                    "SELECT id, title, platform, -1, igdb_id, igdb_checked_at FROM games "
                    "WHERE (edited IS NULL OR edited = 0)").fetchall()
                if r[1] in overrides["igdb"] and r[0] not in pending_ids
                and (r[5] is None or (r[4] or 0) != overrides["igdb"][r[1]])
            ]
            rows = [r[:4] for r in changed] + list(rows)
        if limit:
            rows = rows[:limit]

        done = found = 0
        for gid, t, platform, _prio in rows:
            if time_budget is not None and time.monotonic() - started > time_budget:
                break
            data = lookup(t, platform, overrides, client_id, token)
            done += 1
            found += bool(data)
            if dry_run:
                m = data["_match"] if data else None
                print(f"  {t!r} [{platform}] -> " +
                      (f"{data['name']!r} (sim {m['similarity']}, id {data['id']}, q {m['query']!r}, "
                       f"genres={'yes' if data.get('genres') else 'NO'})" if data else "no match"))
                continue
            write_match(cur, gid, data, client_id, token)
            if done % 25 == 0:
                conn.commit()
        conn.commit()

    return {"pending": len(rows), "checked": done, "matched": found}


def main() -> None:
    parser = argparse.ArgumentParser(description="Enrich games.db with IGDB metadata.")
    parser.add_argument("--force",   action="store_true",
                        help="re-match ALL non-edited rows (fixes wrong earlier matches)")
    parser.add_argument("--dry-run", action="store_true",
                        help="print title -> matched IGDB name/similarity, write nothing")
    parser.add_argument("--limit",   type=int, default=0, help="only process the first N rows")
    parser.add_argument("--title",   help="only this exact store title")
    args = parser.parse_args()

    r = enrich(force=args.force, limit=args.limit, title=args.title, dry_run=args.dry_run)
    print(f"\nDone: {r['matched']}/{r['checked']} matched ({r['pending']} were pending).")


if __name__ == "__main__":
    main()
