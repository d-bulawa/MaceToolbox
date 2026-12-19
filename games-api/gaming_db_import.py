import json
import os
import re
import urllib.request

from gaming_utils import db_connect, get_secret, ts_to_iso, upsert_game, DB_PATH, PSN_LIBRARY_FILE

DB = DB_PATH

CONSOLE_PLATFORMS = {"PS3", "PS4", "PS5", "PSVITA", "Switch", "Xbox", "Xbox360"}

PSN_SKIP = {
    "Netflix", "Prime Video", "YouTube", "Powers", "SHAREfactory",
    "anywhereVR", "Media Player", "Reproductor multimedia", "SingStar™",
}

# Separate trophy lists ("Injustice 2 Trophies", "Firewall Trophy Set") that PSN
# reports next to the actual game — not games themselves.
PSN_TROPHY_LIST = re.compile(r"\s(?:trophies|trophy set)\s*$", re.I)


def category_for(platform: str) -> str:
    return "Console" if platform in CONSOLE_PLATFORMS else "PC"


def import_psn() -> None:
    path = PSN_LIBRARY_FILE
    if not os.path.exists(path):
        print("PSN: file not found, skipped.")
        return

    with open(path, encoding="utf-8") as f:
        data = json.load(f)

    # Same title can appear several times (e.g. multiple PS4 entries for one
    # game); the DB key is (title, platform), so merge them here — summed
    # playtime, latest last_played — instead of letting the last one win.
    merged: dict[tuple, dict] = {}
    for g in data.get("games", []):
        if g["name"] in PSN_SKIP or PSN_TROPHY_LIST.search(g["name"]):
            continue
        raw = g.get("platform", "").replace("PlatformCategory.", "").strip().upper()
        plat = next((p for p in ("PS5", "PS3", "PSVITA") if p in raw), "PS4")
        cur_g = merged.setdefault((g["name"], plat), {
            "source":         "psn",
            "external_id":    None,
            "title":          g["name"],
            "platform":       plat,
            "category":       category_for(plat),
            "playtime_hours": 0,
            "last_played":    None,
        })
        cur_g["playtime_hours"] = round(cur_g["playtime_hours"] + (g.get("play_hours") or 0), 1)
        lp = g.get("last_played")
        if lp and (not cur_g["last_played"] or lp > cur_g["last_played"]):
            cur_g["last_played"] = lp

    with db_connect(DB) as conn:
        cur = conn.cursor()
        for game in merged.values():
            upsert_game(cur, game)
        conn.commit()
    count = len(merged)
    print(f"PSN: {count} entries processed.")


def import_steam() -> None:
    api_key  = get_secret("steam_api")
    steam_id = get_secret("steam_id")

    # Single API call — include_appinfo=1 already returns rtime_last_played
    url = (
        f"https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/"
        f"?key={api_key}&steamid={steam_id}&include_appinfo=1&include_played_free_games=1"
    )
    with urllib.request.urlopen(url) as r:
        data = json.load(r)
    games = data["response"].get("games", [])

    # Build last_played map from the same response (no second API call needed)
    recent_map: dict[int, str] = {}
    for g in games:
        iso = ts_to_iso(g.get("rtime_last_played", 0))
        if iso:
            recent_map[g["appid"]] = iso
    print(f"Steam: {len(recent_map)} games with last_played timestamps found.")

    with db_connect(DB) as conn:
        cur = conn.cursor()
        for g in games:
            appid = g.get("appid")
            upsert_game(cur, {
                "source":         "steam",
                "external_id":    str(appid),
                "title":          g.get("name", ""),
                "platform":       "Steam",
                "category":       "PC",
                "playtime_hours": round(g.get("playtime_forever", 0) / 60, 1),
                "last_played":    recent_map.get(appid),
            })
        conn.commit()
    print(f"Steam: {len(games)} entries processed.")


if __name__ == "__main__":
    import_psn()
    import_steam()

    with db_connect(DB) as conn:
        cur = conn.cursor()
        cur.execute("SELECT source, COUNT(*) as n FROM games GROUP BY source")
        for row in cur.fetchall():
            print(f"  DB {row['source']}: {row['n']} entries")
        cur.execute("SELECT COUNT(*) as total FROM games")
        print(f"  DB total: {cur.fetchone()['total']} games")
        cur.execute(
            "SELECT title, last_played FROM games "
            "WHERE source='steam' AND last_played IS NOT NULL "
            "ORDER BY last_played DESC LIMIT 5"
        )
        print("  Steam recently played:")
        for row in cur.fetchall():
            print(f"    {row['title']}: {row['last_played']}")