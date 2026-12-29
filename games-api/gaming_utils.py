"""
Shared utilities of the Mace Games pipeline (games-api). Taken over from the Home Assistant
scripts (scripts/gaming_*.py in the HA config repo, 2026-12-19); paths and secrets now come
from the environment instead of /config and secrets.yaml.

Usage:
    from gaming_utils import get_secret, get_igdb_token, igdb_post, db_connect, upsert_game, write_json
"""

import difflib
import json
import os
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import yaml
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR            = os.environ.get("GAMES_DATA_DIR", "/data")
DB_PATH             = os.path.join(DATA_DIR, "games.db")
TOKEN_CACHE         = os.path.join(DATA_DIR, "igdb_token.json")
PSN_LIBRARY_FILE    = os.path.join(DATA_DIR, "psn_library.json")
HEROIC_EXPORT_FILE  = os.path.join(DATA_DIR, "heroic_library.json")
SUMMARY_FILE        = os.path.join(DATA_DIR, "games_summary.json")
FREE_GAMES_FILE     = os.path.join(DATA_DIR, "free_games.json")
OVERRIDES_FILE      = os.path.join(DATA_DIR, "overrides.yaml")

# ── Secrets ──────────────────────────────────────────────────────────────────
# Old secrets.yaml key -> environment variable (set in .env, never in the repo).
SECRET_ENV = {
    "steam_api":          "GAMES_STEAM_API_KEY",
    "steam_id":           "GAMES_STEAM_ID",
    "psn_npsso":          "GAMES_PSN_NPSSO",
    "igdb_client_id":     "GAMES_IGDB_CLIENT_ID",
    "igdb_client_secret": "GAMES_IGDB_CLIENT_SECRET",
}


def get_secret(key: str) -> str:
    """Read a credential from the environment. A missing one raises KeyError (the step is skipped)."""
    env = SECRET_ENV.get(key, "GAMES_" + key.upper())
    value = os.environ.get(env, "").strip()
    if not value:
        raise KeyError(f"{env} is not set")
    return value


def has_secret(key: str) -> bool:
    try:
        get_secret(key)
        return True
    except KeyError:
        return False


# ── Database ──────────────────────────────────────────────────────────────────

def db_connect(path: str = DB_PATH) -> sqlite3.Connection:
    """Open a SQLite connection with Row factory enabled.
    Waits up to 30 s for a lock, so the scheduled sync and a manual
    IGDB re-match (python3 gaming_db_igdb_metadata.py) can overlap safely."""
    conn = sqlite3.connect(path, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def upsert_game(cur: sqlite3.Cursor, game: dict, *, keep_max_playtime: bool = False) -> None:
    """
    Insert or update a row in `games`, keyed on (source, title, platform).
    `game` must already include source, external_id, title, platform, category,
    playtime_hours, last_played. Optional: kind ("game" | "asset" | "dlc" |
    "extra" | "app", default "game"), kind_detail, image_url (store box art).

    keep_max_playtime=False (default): incoming playtime_hours always wins
        (sources that report an authoritative total, e.g. PSN/Steam).
    keep_max_playtime=True: playtime_hours only increases, never decreases
        (sources whose export can undercount an in-progress session, e.g. Heroic).
    """
    playtime_sql = (
        "CASE WHEN excluded.playtime_hours > games.playtime_hours "
        "THEN excluded.playtime_hours ELSE games.playtime_hours END"
        if keep_max_playtime else "excluded.playtime_hours"
    )
    cur.execute(
        f"""
        INSERT INTO games (source, external_id, title, platform, category,
                           playtime_hours, last_played, kind, kind_detail, image_url, updated_at)
        VALUES (:source, :external_id, :title, :platform, :category,
                :playtime_hours, :last_played, :kind, :kind_detail, :image_url, :updated_at)
        ON CONFLICT(source, title, platform) DO UPDATE SET
            playtime_hours = {playtime_sql},
            category       = excluded.category,
            external_id    = COALESCE(excluded.external_id, games.external_id),
            last_played    = COALESCE(excluded.last_played, games.last_played),
            kind           = excluded.kind,
            kind_detail    = excluded.kind_detail,
            image_url      = COALESCE(excluded.image_url, games.image_url),
            updated_at     = excluded.updated_at
        """,
        {"kind": "game", "kind_detail": None, "image_url": None,
         **game, "updated_at": datetime.now(timezone.utc).isoformat()},
    )


# Epic/FAB marketplace items that are not games. Only a fallback for exports
# written before heroic_export.ps1 carried Epic's own category ("kind"):
#   BasicMon8bfbc4fff474V7   – FAB/Marketplace code plugin or asset (8 chars + 12 hex + V<n>)
#   CitySample_5.6, …UE57    – Unreal Engine sample projects, one per engine version
#   "… Format Audience"      – FAB listings for Unity/FBX/Blender formats
_FAB_ID = re.compile(r"^[A-Za-z0-9]{8}[0-9a-f]{12}V\d+$|_5\.\d+$|UE5\d$")


def guess_epic_kind(title: str, external_id: str | None) -> str:
    if _FAB_ID.search(external_id or "") or title.endswith(" Format Audience"):
        return "asset"
    return "game"


# ── JSON output ──────────────────────────────────────────────────────────────

def write_json(path: str, data: dict) -> None:
    """Write data as pretty JSON, creating parent directories as needed."""
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    # Through a temporary file: a sync and a play report (server.py) may write the summary at the same time.
    tmp = out.with_name(f"{out.name}.{threading.get_ident()}.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, out)


# ── IGDB / Twitch auth ────────────────────────────────────────────────────────

def _fetch_new_token(client_id: str, client_secret: str) -> dict:
    """Request a fresh OAuth token from Twitch and return the full payload."""
    data = urllib.parse.urlencode({
        "client_id":     client_id,
        "client_secret": client_secret,
        "grant_type":    "client_credentials",
    }).encode()
    with urllib.request.urlopen("https://id.twitch.tv/oauth2/token", data=data) as r:
        payload = json.load(r)
    # Store absolute expiry (subtract 5-minute safety margin)
    payload["expires_at"] = time.time() + payload.get("expires_in", 3600) - 300
    return payload


def get_igdb_token(client_id: str, client_secret: str) -> str:
    """
    Return a valid IGDB access token, using a local cache to avoid
    re-authenticating on every script run (tokens are valid ~60 days).
    """
    cache = Path(TOKEN_CACHE)
    if cache.exists():
        try:
            cached = json.loads(cache.read_text(encoding="utf-8"))
            if cached.get("expires_at", 0) > time.time():
                return cached["access_token"]
        except (json.JSONDecodeError, KeyError):
            pass  # Cache corrupt — fetch a new token

    payload = _fetch_new_token(client_id, client_secret)
    cache.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    try:
        os.chmod(cache, 0o600)
    except OSError:
        pass
    return payload["access_token"]


def igdb_post(endpoint: str, query: str, client_id: str, token: str) -> list:
    """
    POST an APIcalypse query to an IGDB endpoint.
    Returns a list of result dicts, or [] on HTTP error.
    """
    req = urllib.request.Request(
        f"https://api.igdb.com/v4/{endpoint}",
        data=query.encode(),
        headers={
            "Client-ID":     client_id,
            "Authorization": f"Bearer {token}",
            "Content-Type":  "text/plain",
            "Accept":        "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print(f"  IGDB HTTP {e.code} on /{endpoint}: {e.read().decode()[:120]}")
        return []
    except Exception as e:
        print(f"  IGDB error on /{endpoint}: {e}")
        return []


def clean_title(title: str) -> str:
    """
    Normalize store punctuation that breaks IGDB search queries.
    Trademark signs become a space, not nothing: "ACE COMBAT™7" -> "ACE COMBAT 7",
    "LittleBigPlanet™3" -> "LittleBigPlanet 3" (removing them glued words together).
    Typographic quotes/dashes become ASCII ("Marvel’s", "Witcher 3 — Remastered").
    """
    t = re.sub(r'["“”„]', "", title)
    t = re.sub(r"[‘’‚´`]", "'", t)
    t = re.sub(r"\s*[—–]\s*", " - ", t)
    t = re.sub(r"\s*(?:™|®|©|\(tm\)|\(r\))\s*", " ", t, flags=re.I)
    t = re.sub(r"\s+([:,!?])", r"\1", t)              # "Batman ™: X" -> "Batman: X"
    return re.sub(r"\s+", " ", t).strip()


# ── Date helpers ─────────────────────────────────────────────────────────────

def ts_to_iso(unix_ts: int | None) -> str | None:
    """Convert a Unix timestamp to an ISO-8601 UTC string, or None."""
    if not unix_ts:
        return None
    try:
        return datetime.fromtimestamp(unix_ts, tz=timezone.utc).isoformat()
    except (OSError, OverflowError, ValueError):
        return None


def fmt_date(unix_ts: int | None) -> str | None:
    """Convert a Unix timestamp to dd/mm/yyyy (for display fields)."""
    if not unix_ts:
        return None
    try:
        return datetime.fromtimestamp(unix_ts, tz=timezone.utc).strftime("%d/%m/%Y")
    except (OSError, OverflowError, ValueError):
        return None

# ── IGDB title matching ──────────────────────────────────────────────────────
# `search ... limit 1` returns whatever IGDB ranks first, which is often a DLC,
# an edition/bundle entry (has a cover but no genres/summary) or an unrelated
# game with a similar name. igdb_find_game() instead pulls several candidates,
# drops ones whose name doesn't really match, and prefers the base game.
# When full-text search finds nothing it falls back to exact-name lookups on
# games, alternative_names (German store titles such as "LEGO Batman 3:
# Jenseits von Gotham") and game_localizations — IGDB's search ignores those.

IGDB_PLATFORM_IDS = {
    "PS5": 167, "PS4": 48, "PS3": 9, "PSVITA": 46, "PC": 6,
    "Steam": 6, "Epic": 6, "GOG": 6, "Amazon": 6,
    "Switch": 130, "Xbox": 49, "Xbox360": 12,
}
IGDB_MIN_SIMILARITY = 0.78
IGDB_SUBTITLE_MIN_SIMILARITY = 0.95   # for the "drop the ' - subtitle'" variant only
IGDB_FIND_FIELDS = (
    "name, alternative_names.name, game_localizations.name, cover.image_id, genres, "
    "themes, summary, first_release_date, rating, rating_count, platforms, parent_game, "
    "version_parent, age_ratings"
)

# Text that appears in store/console titles but not in IGDB names.
# (" VR" is deliberately NOT here: "Batman: Arkham VR" is the real name.)
_TAGS = re.compile(
    r"\((?:playstation|ps\s?\d|ger|de|en|fr|es|it|\d{4})[^)]*\)"   # (PlayStation®5) (GER) (2011)
    r"|\bps\d\s*&\s*ps\d"                                           # PS4 & PS5
    r"|\s-\s*(?:multiplayer|single player|public testing|experimental)\b.*$"
    r"|\s+(?:trophies|trophy set|demo|beta|tech beta|playtest|single player|multiplayer|"
    r"experimental|ptr|cte)\s*$",
    re.I,
)
_EDITIONS = re.compile(
    r"\b(?:game of the year(?: edition)?|goty(?: edition)?|definitive edition|"
    r"(?:deluxe|ultimate|complete|gold|standard|anniversary|german|special|steam|enhanced) edition|"
    r"director'?s cut|remastered|hd)\b",
    re.I,
)


def _norm_title(name: str) -> str:
    return re.sub(r"[\W_]+", "", name.casefold())


def _squash(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip(" -–:,/")


def title_variants(title: str) -> list[tuple[str, float]]:
    """
    (search string, minimum similarity) pairs to try for a game title, most
    literal first. Later variants are progressively looser.
    """
    v0 = _squash(_TAGS.sub("", _TAGS.sub("", clean_title(title))))
    v1 = _squash(_EDITIONS.sub("", v0))
    v2 = re.sub(r"^AC\b", "Assassin's Creed", v0)           # PSN abbreviates ("AC Brotherhood")
    v3 = _squash(v1.split(" / ")[0])                        # "Valiant Hearts: … / Soldats Inconnus …"
    v4 = _squash(re.sub(r"\([^)]*\)", "", v1))               # "Mafia II (Classic)", "Quake II (Original)"
    v5 = _squash(v4.split(" - ")[0]) if " - " in v4 else ""  # "Batman: The Enemy Within - The Telltale Series"
    out: list[tuple[str, float]] = []
    for v, min_sim in ((v0, IGDB_MIN_SIMILARITY), (v1, IGDB_MIN_SIMILARITY), (v2, IGDB_MIN_SIMILARITY),
                       (v3, IGDB_MIN_SIMILARITY), (v4, IGDB_MIN_SIMILARITY), (v5, IGDB_SUBTITLE_MIN_SIMILARITY)):
        if len(v) >= 2 and v.lower() not in (o[0].lower() for o in out):
            out.append((v, min_sim))
    return out


def _candidate_score(query: str, platform_id: int | None, c: dict) -> tuple[float, float]:
    """(similarity 0..1, ranking score). Higher is better."""
    q = _norm_title(query)
    names = ([c.get("name") or ""]
             + [a.get("name", "") for a in c.get("alternative_names", []) or []]
             + [a.get("name", "") for a in c.get("game_localizations", []) or []])
    sim = max((difflib.SequenceMatcher(None, q, _norm_title(n)).ratio() for n in names if n), default=0.0)
    score = sim * 100
    if c.get("genres"):
        score += 15                                    # real entry, not a stub/edition
    if not c.get("parent_game") and not c.get("version_parent"):
        score += 10                                    # base game, not DLC/edition
    if platform_id and platform_id in (c.get("platforms") or []):
        score += 5
    score += min(c.get("rating_count") or 0, 100) / 20  # popularity tie-break
    return sim, score


def _apicalypse_str(s: str) -> str:
    return s.replace("\\", "").replace('"', "")


def _igdb_exact_name(query: str, client_id: str, token: str, rate: float) -> list[dict]:
    """Case-insensitive exact-name lookup on games, alternative names and localizations."""
    q = _apicalypse_str(query)
    hits = igdb_post("games", f'fields {IGDB_FIND_FIELDS}; where name ~ "{q}"; limit 5;', client_id, token)
    time.sleep(rate)
    if hits:
        return hits
    game_ids: list[int] = []
    for endpoint in ("alternative_names", "game_localizations"):
        rows = igdb_post(endpoint, f'fields game; where name ~ "{q}"; limit 5;', client_id, token)
        time.sleep(rate)
        game_ids += [r["game"] for r in rows if r.get("game")]
        if game_ids:
            break
    if not game_ids:
        return []
    ids = ",".join(str(int(i)) for i in dict.fromkeys(game_ids))
    hits = igdb_post("games", f"fields {IGDB_FIND_FIELDS}; where id = ({ids});", client_id, token)
    time.sleep(rate)
    for h in hits:                                     # the alias that matched counts as a name
        h.setdefault("alternative_names", []).append({"name": query})
    return hits


def igdb_get_game(igdb_id: int, client_id: str, token: str, rate: float = 0.26) -> dict | None:
    """Fetch one game by IGDB id (used for manual overrides)."""
    rows = igdb_post("games", f"fields {IGDB_FIND_FIELDS}; where id = {int(igdb_id)};", client_id, token)
    time.sleep(rate)
    if not rows:
        return None
    game = _fill_from_parent(dict(rows[0]), client_id, token, rate)
    game["_match"] = {"similarity": 1.0, "query": f"override:{igdb_id}"}
    return game


def _fill_from_parent(game: dict, client_id: str, token: str, rate: float) -> dict:
    """An edition/DLC stub without genres borrows the missing fields from its base game."""
    parent_id = game.get("version_parent") or game.get("parent_game")
    if parent_id and not game.get("genres"):
        parents = igdb_post(
            "games", f"fields {IGDB_FIND_FIELDS}; where id = {int(parent_id)};", client_id, token)
        time.sleep(rate)
        for k, v in (parents[0] if parents else {}).items():
            if k != "id" and not game.get(k):
                game[k] = v
    return game


def igdb_find_game(title: str, platform: str | None, client_id: str, token: str,
                   rate: float = 0.26) -> dict | None:
    """
    Best IGDB match for a library title, or None. The result is IGDB's game dict
    (IGDB_FIND_FIELDS) plus `_match` = {"similarity", "query"}. When the best
    hit is an edition/DLC stub with no genres, missing fields are filled from
    its base game (version_parent / parent_game) so cover and info agree.
    """
    platform_id = IGDB_PLATFORM_IDS.get(platform or "")
    variants = title_variants(title)
    best = None                                        # (score, sim, query, candidate)

    def consider(query: str, min_sim: float, results: list[dict]) -> None:
        nonlocal best
        for c in results:
            sim, score = _candidate_score(query, platform_id, c)
            # A DLC/expansion only counts when its name is (almost) exactly the title —
            # otherwise "DCS World Steam Edition" ends up as some "DCS World: <module>" DLC.
            need = max(min_sim, IGDB_SUBTITLE_MIN_SIMILARITY) if c.get("parent_game") else min_sim
            if sim >= need and (best is None or score > best[0]):
                best = (score, sim, query, c)

    for query, min_sim in variants:
        q = _apicalypse_str(query)
        consider(query, min_sim, igdb_post(
            "games", f'search "{q}"; fields {IGDB_FIND_FIELDS}; limit 10;', client_id, token))
        time.sleep(rate)
        if best and best[1] >= 0.95 and best[3].get("genres"):
            break                                      # near-exact base match — no need to try more variants
    if best is None:
        # Full-text search misses localized titles and some stop-word-heavy names
        # ("This Is the Police"); try exact-name lookups on the two most literal variants.
        for query, min_sim in variants[:2]:
            consider(query, min_sim, _igdb_exact_name(query, client_id, token, rate))
            if best:
                break
    if best is None:
        return None

    game = _fill_from_parent(dict(best[3]), client_id, token, rate)
    game["_match"] = {"similarity": round(best[1], 2), "query": best[2]}
    return game


# ── Grouping (one dashboard entry per game across platforms) ─────────────────

def group_title_key(title: str) -> str:
    """
    Platform-independent key for a store title: trademark signs, store tags
    ("(PlayStation®5)", "Trophies") and edition words removed, punctuation and
    case ignored. "Batman™: Arkham VR" and "Batman: Arkham VR" share a key.
    """
    v0 = _squash(_TAGS.sub("", _TAGS.sub("", clean_title(title))))
    return _norm_title(_squash(_EDITIONS.sub("", v0)))


# ── Manual overrides (<data>/overrides.yaml) ─────────────────────────────────


def load_overrides(path: str = OVERRIDES_FILE) -> dict:
    """
    {"igdb": {store title: igdb id | 0}}. Missing file -> empty overrides.
    0 means "never look this title up on IGDB".
    """
    p = Path(path)
    if not p.exists():
        return {"igdb": {}}
    data = yaml.safe_load(p.read_text(encoding="utf-8")) or {}
    igdb = {str(k): int(v or 0) for k, v in (data.get("igdb") or {}).items()}
    return {"igdb": igdb}
