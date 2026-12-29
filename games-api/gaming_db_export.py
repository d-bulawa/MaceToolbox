"""
gaming_db_export.py
Export games.db to www/data/games_summary.json.

Consumers (keep this list in sync when adding/removing fields):
  - www/dashboards/games-dashboard-v3.html  -> updated, all_games, fab_assets
  - sensor.games_summary (REST, configuration.yaml) -> total_games (state), total_hours,
    total_assets, updated (read by the HomeLab_Dashboard "Games" card and by Assist)

all_games has ONE entry per game: rows of the same game on several platforms/stores
are merged (same IGDB game, or same title once ™/editions/store tags are ignored).
  title, platform ("Multiple" when owned on 2+ platforms), platforms[], category,
  playtime_hours (summed across platforms), last_played (latest), metadata from the
  best-matched row, steam_appid (cover fallback), entries[] = the per-store rows.
Within ONE platform, duplicate rows (PSN lists some games under two localized names
with identical playtime) count once: the max is taken, not the sum.

FAB / Unreal Marketplace items (kind = 'asset') are not games; they go to fab_assets.

Stats blocks the old v2 dashboard used (by_platform, by_genre, top15_playtime,
recently_played, per-source counts/hours, trophies) were dropped with v3;
PSN trophies are still available via sensor.psn_library_data.
"""

from datetime import datetime, timezone

from gaming_utils import db_connect, group_title_key, write_json, DB_PATH, SUMMARY_FILE

META_FIELDS = ("cover_image_id", "rating", "age_rating", "genres", "themes", "summary", "release_date")
PLATFORM_ORDER = ["PS5", "PS4", "PS3", "PSVITA", "Steam", "Epic", "GOG", "Amazon", "Mace"]


class _UnionFind:
    def __init__(self, n: int):
        self.p = list(range(n))

    def find(self, i: int) -> int:
        while self.p[i] != i:
            self.p[i] = self.p[self.p[i]]
            i = self.p[i]
        return i

    def union(self, a: int, b: int) -> None:
        self.p[self.find(a)] = self.find(b)


def group_rows(rows: list[dict]) -> list[list[dict]]:
    """Rows that share an IGDB game or a normalized title end up in one group."""
    uf = _UnionFind(len(rows))
    first_by_key: dict[tuple, int] = {}
    for i, r in enumerate(rows):
        keys = [("t", group_title_key(r["title"]))]
        igdb = r.get("igdb_parent") or r.get("igdb_id")
        if igdb:
            keys.append(("i", int(igdb)))
        for k in keys:
            if k[1] in ("", 0):
                continue
            if k in first_by_key:
                uf.union(i, first_by_key[k])
            else:
                first_by_key[k] = i
    groups: dict[int, list[dict]] = {}
    for i, r in enumerate(rows):
        groups.setdefault(uf.find(i), []).append(r)
    return list(groups.values())


def merge_group(rows: list[dict]) -> dict:
    rows = sorted(rows, key=lambda r: (-(r["playtime_hours"] or 0), not r.get("genres"), len(r["title"])))
    primary = rows[0]
    meta    = next((r for r in rows if r.get("genres")), None) or \
              next((r for r in rows if r.get("cover_image_id")), primary)

    per_platform: dict[str, float] = {}
    for r in rows:
        per_platform[r["platform"]] = max(per_platform.get(r["platform"], 0), r["playtime_hours"] or 0)
    platforms = sorted(per_platform, key=lambda p: (-per_platform[p],
                       PLATFORM_ORDER.index(p) if p in PLATFORM_ORDER else 99))
    categories = sorted({r["category"] for r in rows if r.get("category")})

    game = {
        "title":          primary["title"],
        "platform":       platforms[0] if len(platforms) == 1 else "Multiple",
        "platforms":      platforms,
        "category":       categories[0] if len(categories) == 1 else "Mixed",
        "categories":     categories,
        "source":         primary["source"],
        "external_id":    primary["external_id"],
        "playtime_hours": round(sum(per_platform.values()), 1),
        "last_played":    max((r["last_played"] for r in rows if r.get("last_played")), default=None),
        **{f: meta.get(f) for f in META_FIELDS},
        "age_rating":     next((r["age_rating"] for r in [meta, *rows] if r.get("age_rating") is not None), None),
        "steam_appid":    next((r["external_id"] for r in rows if r["source"] == "steam"), None),
        "image_url":      next((r["image_url"] for r in rows if r.get("image_url")), None),
        "igdb_id":        meta.get("igdb_parent") or meta.get("igdb_id") or None,
    }
    if len(rows) > 1:
        game["entries"] = [
            {k: r[k] for k in ("title", "platform", "category", "source", "playtime_hours", "last_played")}
            for r in rows
        ]
    return game


def main() -> None:
    with db_connect(DB_PATH) as conn:
        cur = conn.cursor()
        cur.execute("""
            SELECT title, platform, category, source, playtime_hours, external_id, cover_image_id,
                   rating, age_rating, genres, themes, summary, release_date, last_played,
                   COALESCE(kind, 'game') AS kind, kind_detail, image_url, igdb_id, igdb_parent
            FROM games ORDER BY playtime_hours DESC
        """)
        rows = [dict(r) for r in cur.fetchall()]

    game_rows  = [r for r in rows if r["kind"] != "asset"]
    asset_rows = [r for r in rows if r["kind"] == "asset"]

    games = sorted((merge_group(g) for g in group_rows(game_rows)),
                   key=lambda g: -(g["playtime_hours"] or 0))
    assets = sorted(({"title": r["title"], "kind_detail": r["kind_detail"], "platform": r["platform"],
                      "external_id": r["external_id"]} for r in asset_rows),
                    key=lambda a: a["title"].casefold())

    summary = {
        "updated":      datetime.now(timezone.utc).isoformat(),
        "total_games":  len(games),
        "total_hours":  round(sum(g["playtime_hours"] or 0 for g in games), 1),
        "total_assets": len(assets),
        "all_games":    games,
        "fab_assets":   assets,
    }
    write_json(SUMMARY_FILE, summary)

    merged = sum(1 for g in games if "entries" in g)
    multi  = sum(1 for g in games if g["platform"] == "Multiple")
    print(f"Export: {len(games)} games from {len(game_rows)} rows ({merged} merged, {multi} on "
          f"multiple platforms), {summary['total_hours']}h | {len(assets)} FAB assets")


if __name__ == "__main__":
    main()
