"""
sync.py
Full library sync (was gaming_db_sync.py, run by a Home Assistant command_line sensor):
  schema migration -> PSN library fetch -> DB import (PSN, Steam, Heroic, own games)
  -> IGDB enrichment of new/unmatched rows (time-boxed) -> export to games_summary.json.

run() returns the result dict that server.py stores in status.json and serves at /api/status:
  { "status": "ok"|"partial"|"error", "updated": "...", "psn": 312, "steam": 891, "total": 1203,
    "assets": 210, "igdb_checked": 40, "igdb_pending": 120, "skipped": ["psn"], "step"/"error"/"psn_error" }

A source without credentials (GAMES_STEAM_*, GAMES_PSN_NPSSO, GAMES_IGDB_*) is skipped and listed in
"skipped"; the Heroic import only runs once the Windows PC has uploaded an export.

Can also be run by hand inside the container:  python3 sync.py
"""

import contextlib
import json
import os
import sys
from datetime import datetime, timezone

import gaming_db_init
import gaming_psn_library
import gaming_db_import
import gaming_heroic_import
import gaming_own_games
import gaming_db_igdb_metadata
import gaming_db_export
from gaming_utils import db_connect, has_secret, DB_PATH

# Seconds the IGDB step may spend per run; whatever is left over is picked up by the next run
# (new games first). No HA timeout any more, so this is only about not hammering IGDB.
IGDB_TIME_BUDGET = float(os.environ.get("GAMES_IGDB_BUDGET", "600"))


def counts() -> dict:
    with db_connect(DB_PATH) as conn:
        cur = conn.cursor()
        cur.execute("SELECT source, COUNT(*) FROM games GROUP BY source")
        by_source = dict(cur.fetchall())
        cur.execute("SELECT COALESCE(kind, 'game'), COUNT(*) FROM games GROUP BY 1")
        by_kind = dict(cur.fetchall())
    return {"by_source": by_source, "by_kind": by_kind}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run(log=sys.stderr) -> dict:
    psn_error = None
    igdb: dict = {}
    skipped: list[str] = []
    steps = [("init", gaming_db_init.main)]
    if has_secret("psn_npsso"):
        steps += [("psn", gaming_psn_library.main), ("import_psn", gaming_db_import.import_psn)]
    else:
        skipped.append("psn")
        steps.append(("import_psn", gaming_db_import.import_psn))   # an older psn_library.json still counts
    if has_secret("steam_api") and has_secret("steam_id"):
        steps.append(("import_steam", gaming_db_import.import_steam))
    else:
        skipped.append("steam")
    steps.append(("heroic", gaming_heroic_import.main))
    steps.append(("own", gaming_own_games.import_own))
    if has_secret("igdb_client_id") and has_secret("igdb_client_secret"):
        steps.append(("igdb", lambda: gaming_db_igdb_metadata.enrich(time_budget=IGDB_TIME_BUDGET)))
    else:
        skipped.append("igdb")
    steps.append(("export", gaming_db_export.main))

    for step_name, step_fn in steps:
        try:
            with contextlib.redirect_stdout(log):
                ret = step_fn()
            if step_name == "psn":
                psn_error = ret
            elif step_name == "igdb":
                igdb = ret or {}
        except Exception as e:
            if step_name == "igdb":
                # IGDB down / token problem: keep syncing, just without new metadata
                igdb = {"error": f"{type(e).__name__}: {e}"}
                continue
            return {"status": "error", "step": step_name, "error": f"{type(e).__name__}: {e}",
                    "updated": now(), "skipped": skipped}

    c = counts()
    result = {
        "status":       "partial" if psn_error or igdb.get("error") else "ok",
        "updated":      now(),
        "psn":          c["by_source"].get("psn", 0),
        "steam":        c["by_source"].get("steam", 0),
        "epic":         c["by_source"].get("epic", 0),
        "gog":          c["by_source"].get("gog", 0),
        "amazon":       c["by_source"].get("amazon", 0),
        "own":          c["by_source"].get("mace", 0),
        "total":        sum(c["by_source"].values()),
        "assets":       c["by_kind"].get("asset", 0),
        "igdb_checked": igdb.get("checked", 0),
        "igdb_pending": max(igdb.get("pending", 0) - igdb.get("checked", 0), 0),
        "skipped":      skipped,
    }
    if psn_error:
        result["psn_error"] = psn_error
    if igdb.get("error"):
        result["error"] = f"IGDB: {igdb['error']}"
    return result


if __name__ == "__main__":
    print(json.dumps(run()))
