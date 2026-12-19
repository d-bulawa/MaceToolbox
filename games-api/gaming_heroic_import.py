"""
gaming_heroic_import.py
Import Heroic Games Launcher library (Epic, GOG, Amazon) into games.db.

Reads <data>/heroic_library.json, uploaded by windows/heroic_export.ps1
(scheduled task on the Windows gaming PC) through POST /api/heroic.

Platform values written to DB:  Epic | GOG | Amazon
Category always:                PC
Source values:                  epic | gog | amazon  (internal, for dedup only)
Kind values:                    game | asset (FAB/Unreal Marketplace) | dlc | extra
"""

import json
import os

from gaming_utils import db_connect, guess_epic_kind, upsert_game, DB_PATH, HEROIC_EXPORT_FILE

DB            = DB_PATH
HEROIC_FILE   = HEROIC_EXPORT_FILE


def main() -> None:
    if not os.path.exists(HEROIC_FILE):
        print(f"Heroic library not found: {HEROIC_FILE}")
        print("Run heroic_export.ps1 on your Windows PC first.")
        return

    with open(HEROIC_FILE, encoding="utf-8-sig") as f:
        try:
            data = json.load(f)
        except json.JSONDecodeError as e:
            # File is written externally by a script on a separate PC and synced in —
            # a sync caught mid-write can leave it truncated/malformed. Skip this run
            # rather than aborting the whole gaming_db_sync chain.
            print(f"Heroic library unreadable, skipped: {e}")
            return

    games    = data.get("games", [])
    updated  = data.get("updated", "unknown")
    counts   = {"Epic": 0, "GOG": 0, "Amazon": 0}
    kinds: dict[str, int] = {}

    with db_connect(DB) as conn:
        cur = conn.cursor()
        for g in games:
            platform = g.get("platform", "Epic")
            source   = g.get("source", platform.lower())
            # "kind" comes from Epic's own store category (heroic_export.ps1);
            # older exports without it fall back to the ID/title heuristic.
            kind = g.get("kind") or (guess_epic_kind(g["title"], g.get("external_id"))
                                     if source == "epic" else "game")
            upsert_game(cur, {
                "source":         source,
                "external_id":    g.get("external_id"),
                "title":          g["title"],
                "platform":       platform,
                "category":       "PC",
                "playtime_hours": g.get("playtime_hours", 0),
                "last_played":    g.get("last_played"),
                "kind":           kind,
                "kind_detail":    g.get("kind_detail"),
                "image_url":      g.get("image_url"),
            }, keep_max_playtime=True)
            counts[platform] = counts.get(platform, 0) + 1
            kinds[kind] = kinds.get(kind, 0) + 1
        conn.commit()

    total = sum(counts.values())
    print(f"Heroic import: {total} entries (source date: {updated}) | "
          + ", ".join(f"{k}: {n}" for k, n in sorted(kinds.items())))
    for plat, n in counts.items():
        if n:
            print(f"  {plat}: {n}")


if __name__ == "__main__":
    main()