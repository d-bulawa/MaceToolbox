"""
gaming_psn_library.py
Fetch PSN game library and trophy summary via psnawp_api.
Writes <data>/psn_library.json (library + trophy summary).
"""

import json
import re
import sys

from gaming_utils import get_secret, write_json, PSN_LIBRARY_FILE

LIBRARY_FILE = PSN_LIBRARY_FILE


def _norm(name: str) -> str:
    """Case/punctuation-insensitive title key (drops ™ ® : ' etc.)."""
    return re.sub(r"[\W_]+", "", name.casefold())

EXCLUDED_TITLES = {
    "Netflix", "Prime Video", "Powers", "YouTube",
    "Media Player", "Reproductor multimedia", "SHAREfactory™", "anywhereVR",
}


def fetch_library(npsso: str) -> dict:
    """Connect to PSN and return structured library + trophy data."""
    from psnawp_api import PSNAWP  # import here so missing lib gives a clear error

    psnawp = PSNAWP(npsso)
    client = psnawp.me()

    # Trophy summary
    trophy_summary = client.trophy_summary()
    trophies = {
        "level":    trophy_summary.trophy_level,
        "platinum": trophy_summary.earned_trophies.platinum,
        "gold":     trophy_summary.earned_trophies.gold,
        "silver":   trophy_summary.earned_trophies.silver,
        "bronze":   trophy_summary.earned_trophies.bronze,
    }

    # Build set of titles where the platinum trophy has been earned.
    # psnawp returns trophy groups per title; we look for a trophy of type
    # PLATINUM with earned=True. Failures are silently skipped per title.
    platinum_titles: set[str] = set()
    for title in client.title_stats():
        if title.name in EXCLUDED_TITLES:
            continue
        try:
            for group in title.trophy_groups():
                for trophy in group.trophies():
                    if str(trophy.trophy_type).upper() == "PLATINUM" and trophy.earned:
                        platinum_titles.add(title.name)
                        break
        except Exception:
            pass  # trophy data unavailable for this title — skip

    # Game library
    titles = []
    for title in client.title_stats():
        if title.name in EXCLUDED_TITLES:
            continue
        duration = title.play_duration
        seconds  = int(duration.total_seconds()) if duration else 0
        titles.append({
            "name":         title.name,
            "play_count":   title.play_count,
            "play_hours":   round(seconds / 3600, 1),
            "platform":     str(title.category).replace("PlatformCategory.", "") if title.category else "UNKNOWN",
            "last_played":  title.last_played_date_time.isoformat() if title.last_played_date_time else None,
            "has_platinum": title.name in platinum_titles,
        })

    # title_stats() only lists PS4/PS5 titles that have play-time tracking, so
    # PS3/Vita games and anything that only shows up in the trophy list are
    # missing. Add those from the trophy list (0 h — PSN has no playtime for
    # them). Best-effort: a failure here must not lose the main library.
    trophy_only = 0
    try:
        known = {_norm(t["name"]) for t in titles}
        for tt in client.trophy_titles():
            name = tt.title_name
            if not name or name in EXCLUDED_TITLES or _norm(name) in known:
                continue
            known.add(_norm(name))
            plats = {str(getattr(p, "value", p)).upper() for p in (tt.title_platform or [])}
            plat  = next((p for p in ("PS5", "PS4", "PS3", "PSVITA") if p in plats), "UNKNOWN")
            last  = getattr(tt, "last_updated_datetime", None)
            titles.append({
                "name":         name,
                "play_count":   0,
                "play_hours":   0.0,
                "platform":     plat,
                "last_played":  last.isoformat() if last else None,
                "has_platinum": bool(getattr(tt.earned_trophies, "platinum", 0)),
                "trophy_only":  True,
            })
            trophy_only += 1
    except Exception as e:
        print(f"PSN: trophy-title supplement skipped ({type(e).__name__}: {e})", file=sys.stderr)

    titles_sorted = sorted(titles, key=lambda x: x["play_hours"], reverse=True)
    total_hours   = round(sum(t["play_hours"] for t in titles), 1)
    played        = [t["last_played"] for t in titles if t["last_played"]]
    updated       = max(played) if played else None

    return {
        "library": {
            "games":   titles_sorted,
            "updated": updated,
        },
        "summary": {
            "online_id":        client.online_id,
            "game_count":       len(titles),
            "trophy_only":      trophy_only,
            "total_play_hours": total_hours,
            "trophy_level":     trophies["level"],
            "trophies":         trophies,
            "top_games":        titles_sorted[:10],
            "most_played":      titles_sorted[0]["name"] if titles_sorted else "None",
            "library_file":     LIBRARY_FILE,
        },
    }


def main() -> str | None:
    """Fetch and write the library. Returns an error message on failure, else None.

    Errors are not raised so a PSN outage doesn't abort the Steam/Heroic import
    chain in gaming_db_sync.py — the caller surfaces the returned message instead.
    """
    try:
        npsso = get_secret("psn_npsso")
    except (FileNotFoundError, KeyError) as e:
        print(json.dumps({"error": f"Secret error: {e}", "game_count": 0, "total_play_hours": 0}))
        return f"Secret error: {e}"

    try:
        data = fetch_library(npsso)

        # Merge trophies into the library file so the dashboard can read them
        library_payload = {
            **data["library"],
            "trophies":    data["summary"]["trophies"],
            "trophy_level": data["summary"]["trophy_level"],
        }
        write_json(LIBRARY_FILE, library_payload)

        # HA command-line sensor reads stdout as JSON
        print(json.dumps(data["summary"], ensure_ascii=False))

    except Exception as e:
        print(json.dumps({"error": str(e), "game_count": 0, "total_play_hours": 0}))
        return f"{type(e).__name__}: {e}"
    return None


if __name__ == "__main__":
    main()