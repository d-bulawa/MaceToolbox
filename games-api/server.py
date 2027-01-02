"""
games-api: backend of Mace Games (tools/games/). Python 3 standard library only (plus the
pipeline's requests/PyYAML/psnawp-api from the image).

Runs the library pipeline that used to live in Home Assistant (Steam, PlayStation, Heroic =
Epic/GOG/Amazon, IGDB metadata, free-games tracker) on its own schedule and serves the result:

  GET  /api/health    no auth: {ok, auth, sources, version}
  GET  /api/summary   counts for the dashboard card (Homepage customapi)
  GET  /api/library   games_summary.json (ETag, gzip): all_games, fab_assets, totals
  GET  /api/free      current free games (PS Plus, Epic, Steam, Luna), new ones marked; Steam wishlist sales and releases
  GET  /api/status    last sync / free-games run, running flag, next runs, missing credentials
  GET  /api/links     links added to games (guides, maps): {links: [{id, game, url, label}]}
  POST /api/links     add one ({game, url, label}, 201) or change one ({id, url, label})
  DELETE /api/links/<id>
  POST /api/redeemed  mark a free game as redeemed or not ({id, redeemed})
  POST /api/sync      start a sync now (202, 409 while one runs)
  POST /api/play      play sessions of Dennis' own games (GAMES_PLAY_TOKEN only)
  POST /api/heroic    upload of the Heroic export from the Windows PC (GAMES_UPLOAD_TOKEN only)

Auth: GAMES_AUTH=homeassistant (default) checks the caller's own Home Assistant token against
GAMES_HA_URL (GET /api/ with that token, cached 10 min); none = dev/test only.
Data: GAMES_DATA_DIR (/data): games.db, overrides.yaml, *.json. See games-api/CLAUDE.md.
"""

import contextlib
import gzip
import hashlib
import hmac
import json
import os
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

VERSION = "0.5.0"

ENV = os.environ.get
PORT = int(ENV("GAMES_PORT", "8795"))
DATA_DIR = ENV("GAMES_DATA_DIR", "/data")
AUTH = ENV("GAMES_AUTH", "homeassistant").strip().lower()
HA_URL = ENV("GAMES_HA_URL", "").strip().rstrip("/")
ALLOWED_ORIGINS = {o.strip().rstrip("/") for o in ENV("GAMES_ALLOWED_ORIGINS", "").split(",") if o.strip()}
UPLOAD_TOKEN = ENV("GAMES_UPLOAD_TOKEN", "").strip()
PLAY_TOKEN = ENV("GAMES_PLAY_TOKEN", "").strip()
SYNC_HOURS = float(ENV("GAMES_SYNC_HOURS", "2"))
FREE_HOURS = float(ENV("GAMES_FREE_HOURS", "6"))
MAX_UPLOAD = int(float(ENV("GAMES_MAX_UPLOAD_MB", "8")) * 1024 * 1024)
SCHEDULE = ENV("GAMES_SCHEDULE", "on").strip().lower() != "off"

STATUS_FILE = os.path.join(DATA_DIR, "status.json")


def log(*args):
    print(datetime.now().strftime("%Y-%m-%d %H:%M:%S"), *args, file=sys.stderr, flush=True)


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── Privileges: start as root only to take over the data folder, then drop ─────

def drop_privileges():
    if not hasattr(os, "getuid") or os.getuid() != 0:
        return
    uid, gid = int(ENV("GAMES_UID", "1000")), int(ENV("GAMES_GID", "1000"))
    os.makedirs(DATA_DIR, exist_ok=True)
    for root, dirs, files in os.walk(DATA_DIR):
        for name in [root] + [os.path.join(root, f) for f in files + dirs]:
            try:
                os.chown(name, uid, gid)
            except OSError:
                pass   # Windows mounts (staging) refuse chown; fine
    os.setgroups([])
    os.setgid(gid)
    os.setuid(uid)


# ── Files ──────────────────────────────────────────────────────────────────

def path(name: str) -> str:
    return os.path.join(DATA_DIR, name)


def read_json(name: str, default=None):
    try:
        with open(path(name), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_atomic(name: str, data: bytes):
    tmp = path(name + ".tmp")
    with open(tmp, "wb") as f:
        f.write(data)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path(name))


# ── Jobs (sync and free games), one at a time each ─────────────────────────

class Jobs:
    def __init__(self):
        self.lock = threading.Lock()
        self.running = {"sync": False, "free": False}
        status = read_json("status.json", {}) or {}
        self.last = {"sync": status.get("sync"), "free": status.get("free")}
        self.next = {"sync": time.time() + 30, "free": time.time() + 20}
        # Fresh data on disk: wait the normal interval instead of syncing right after a restart.
        for job, name, hours in (("sync", "games_summary.json", SYNC_HOURS), ("free", "free_games.json", FREE_HOURS)):
            try:
                age = time.time() - os.path.getmtime(path(name))
                if age < hours * 3600:
                    self.next[job] = time.time() + hours * 3600 - age
            except OSError:
                pass

    def save(self):
        write_atomic("status.json", json.dumps(self.last, indent=2).encode())

    def start(self, job: str) -> bool:
        with self.lock:
            if self.running[job]:
                return False
            self.running[job] = True
        threading.Thread(target=self._run, args=(job,), daemon=True, name=job).start()
        return True

    def soon(self, job: str, seconds: float = 60):
        self.next[job] = min(self.next[job], time.time() + seconds)

    def _run(self, job: str):
        started = time.time()
        log(f"{job}: start")
        try:
            if job == "sync":
                import sync
                result = sync.run()
            else:
                import gaming_free_games_tracker
                gaming_free_games_tracker.main()
                d = read_json("free_games.json", {}) or {}
                result = {"status": "error" if d.get("errors") and not d.get("items") else "ok",
                          "updated": utcnow(), "count": d.get("count", 0), "new_count": d.get("new_count", 0),
                          "errors": [e.get("title", "") for e in d.get("errors") or []]}
                w = d.get("wishlist") or {}
                if not w.get("skipped"):
                    result["wishlist"] = {"sales": len(w.get("sales") or []), "releases": len(w.get("releases") or []),
                                          **({"error": w["error"]} if w.get("error") else {})}
        except Exception as e:
            traceback.print_exc(file=sys.stderr)
            result = {"status": "error", "updated": utcnow(), "error": f"{type(e).__name__}: {e}"}
        result["seconds"] = round(time.time() - started, 1)
        log(f"{job}: {result.get('status')} in {result['seconds']} s")
        with self.lock:
            self.last[job] = result
            self.running[job] = False
            hours = SYNC_HOURS if job == "sync" else FREE_HOURS
            self.next[job] = time.time() + hours * 3600
            try:
                self.save()
            except OSError as e:
                log("status.json:", e)

    def loop(self):
        while True:
            for job in ("free", "sync"):
                if time.time() >= self.next[job] and not self.running[job]:
                    self.start(job)
            time.sleep(15)

    def public(self) -> dict:
        iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()
        return {job: {"running": self.running[job], "last": self.last[job],
                      "next": iso(self.next[job]) if SCHEDULE else None} for job in ("sync", "free")}


JOBS: Jobs | None = None


# ── Auth (the caller's own Home Assistant token) ───────────────────────────

_auth_cache: dict[bytes, tuple[float, bool]] = {}
_fails: dict[str, list[float]] = {}


class AuthError(Exception):
    def __init__(self, status: int, msg: str, code: str = ""):
        super().__init__(msg)
        self.status, self.msg, self.code = status, msg, code


def check_ha_token(token: str) -> bool:
    key = hashlib.sha256(token.encode()).digest()
    hit = _auth_cache.get(key)
    if hit and hit[0] > time.time():
        return hit[1]
    if not HA_URL:
        raise AuthError(503, "GAMES_HA_URL is not set", "ha-unconfigured")
    req = urllib.request.Request(f"{HA_URL}/api/", headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=6) as r:
            ok = r.status == 200
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            ok = False
        else:
            raise AuthError(503, f"Home Assistant answered {e.code}", "ha-unreachable")
    except (urllib.error.URLError, OSError, TimeoutError):
        raise AuthError(503, "Home Assistant is not reachable", "ha-unreachable")
    _auth_cache[key] = (time.time() + (600 if ok else 60), ok)
    if len(_auth_cache) > 500:
        for k in [k for k, v in _auth_cache.items() if v[0] < time.time()]:
            _auth_cache.pop(k, None)
    return ok


def throttled(ip: str) -> bool:
    now = time.time()
    _fails[ip] = [t for t in _fails.get(ip, []) if now - t < 60]
    return len(_fails[ip]) >= 10


def bearer(headers) -> str:
    h = headers.get("Authorization", "")
    return h[7:].strip() if h.lower().startswith("bearer ") else ""


def authenticate(handler):
    if AUTH == "none":
        return
    ip = handler.client_address[0]
    if throttled(ip):
        raise AuthError(429, "Too many failed sign-ins, wait a minute")
    token = bearer(handler.headers)
    if not token:
        raise AuthError(401, "Not signed in: Home Assistant token missing", "no-token")
    if not check_ha_token(token):
        _fails.setdefault(ip, []).append(time.time())
        raise AuthError(401, "Home Assistant rejected the token", "token-rejected")


# ── Heroic upload ──────────────────────────────────────────────────────────

HEROIC_FIELDS = {"title": str, "platform": str, "category": str, "source": str, "external_id": str,
                 "playtime_hours": (int, float), "last_played": str, "kind": str, "kind_detail": str, "image_url": str}
HEROIC_PLATFORMS = {"Epic", "GOG", "Amazon"}
HEROIC_KINDS = {"game", "asset", "dlc", "extra", "app"}


def clean_heroic(payload) -> dict:
    """Rebuild the export from a fixed field list; anything else is dropped."""
    if not isinstance(payload, dict) or not isinstance(payload.get("games"), list):
        raise ValueError("Expected {updated, games: [...]}")
    games = payload["games"]
    if len(games) > 50000:
        raise ValueError("Too many entries")
    out = []
    for g in games:
        if not isinstance(g, dict) or not isinstance(g.get("title"), str) or not g["title"].strip():
            continue
        e = {}
        for k, t in HEROIC_FIELDS.items():
            v = g.get(k)
            if v is None or isinstance(v, bool) or not isinstance(v, t):
                continue
            if isinstance(v, str):
                v = v.strip()[:500]
            e[k] = v
        if e.get("platform") not in HEROIC_PLATFORMS:
            continue
        if e.get("kind") and e["kind"] not in HEROIC_KINDS:
            e.pop("kind")
        if e.get("image_url") and not e["image_url"].startswith("https://"):
            e.pop("image_url")
        e["playtime_hours"] = max(0.0, min(float(e.get("playtime_hours", 0)), 1e6))
        out.append(e)
    if not out:
        raise ValueError("No usable entries")
    updated = payload.get("updated") if isinstance(payload.get("updated"), str) else utcnow()
    return {"updated": updated[:40], "game_count": len(out), "games": out, "received": utcnow()}


# ── HTTP ───────────────────────────────────────────────────────────────────

def summary() -> dict:
    s = read_json("games_summary.json", {}) or {}
    f = read_json("free_games.json", {}) or {}
    new = f.get("new_items") or []
    if new:   # a redeemed game is no news any more (orange box on the dashboard card)
        import gaming_redeemed
        new_count = len(new) - len(gaming_redeemed.among(new))
    else:
        new_count = f.get("new_count", 0)
    return {
        "total_games": s.get("total_games", 0),
        "total_hours": round(s.get("total_hours") or 0),
        "total_assets": s.get("total_assets", 0),
        "free_now": f.get("count", 0),
        "free_new": new_count,
        "wishlist_sales": len((f.get("wishlist") or {}).get("sales") or []),
        "wishlist_releases": len((f.get("wishlist") or {}).get("releases") or []),
        "updated": s.get("updated"),
    }


def sources() -> dict:
    from gaming_utils import has_secret
    return {
        "steam": has_secret("steam_api") and has_secret("steam_id"),
        "psn": has_secret("psn_npsso"),
        "igdb": has_secret("igdb_client_id") and has_secret("igdb_client_secret"),
        "heroic_upload": bool(UPLOAD_TOKEN),
        "heroic_file": os.path.exists(path("heroic_library.json")),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "games-api"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if os.environ.get("GAMES_LOG_REQUESTS") == "1":
            log(self.address_string(), fmt % args)

    # CORS: same host as the request (gateway path /games-api) or listed in GAMES_ALLOWED_ORIGINS
    def cors(self):
        origin = self.headers.get("Origin")
        if not origin:
            return
        host = self.headers.get("Host", "")
        if urlsplit(origin).netloc == host:
            return
        if origin.rstrip("/") in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, If-None-Match")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Expose-Headers", "ETag")
            self.send_header("Access-Control-Max-Age", "600")

    def origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return urlsplit(origin).netloc == self.headers.get("Host", "") or origin.rstrip("/") in ALLOWED_ORIGINS

    def send(self, status: int, body: bytes = b"", ctype="application/json; charset=utf-8", extra=None):
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", ctype)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, status: int, data, extra=None):
        self.send(status, json.dumps(data, ensure_ascii=False).encode(), extra=extra)

    def error(self, status: int, msg: str, code: str = ""):
        self.json(status, {"error": msg, **({"code": code} if code else {})})

    def do_OPTIONS(self):
        if not self.origin_ok():
            return self.error(403, "Origin not allowed")
        self.send(204, b"", ctype="text/plain")

    def route(self):
        return urlsplit(self.path).path.rstrip("/") or "/"

    def do_GET(self):
        self.handle_safe(self._get)

    def do_HEAD(self):
        self.handle_safe(self._get)

    def do_POST(self):
        self.handle_safe(self._post)

    def do_DELETE(self):
        self.handle_safe(self._delete)

    def handle_safe(self, fn):
        try:
            if not self.origin_ok():
                return self.error(403, "Origin not allowed")
            fn()
        except AuthError as e:
            self.error(e.status, e.msg, e.code)
        except BrokenPipeError:
            pass
        except Exception as e:
            traceback.print_exc(file=sys.stderr)
            self.error(500, f"{type(e).__name__}")

    def _get(self):
        r = self.route()
        if r == "/api/health":
            return self.json(200, {"ok": True, "auth": AUTH, "version": VERSION, "sources": sources()})
        if not r.startswith("/api/"):
            return self.error(404, "Not found")
        authenticate(self)
        if r == "/api/summary":
            return self.json(200, summary())
        if r == "/api/status":
            return self.json(200, {**JOBS.public(), "sources": sources(), "schedule": SCHEDULE,
                                   "sync_hours": SYNC_HOURS, "free_hours": FREE_HOURS})
        if r == "/api/free":
            d = read_json("free_games.json")
            if d is None:
                return self.json(200, {"updated": None, "count": 0, "new_count": 0, "items": [], "new_items": [], "errors": [], "redeemed": []})
            d.pop("seen_ids", None)
            d.pop("wishlist_seen", None)
            import gaming_redeemed
            d["redeemed"] = gaming_redeemed.among(d.get("items") or [])
            return self.json(200, d)
        if r == "/api/library":
            return self.library()
        if r == "/api/links":
            import gaming_links
            return self.json(200, {"links": gaming_links.all_links()})
        return self.error(404, "Not found")

    def library(self):
        p = path("games_summary.json")
        try:
            st = os.stat(p)
        except OSError:
            return self.error(404, "No library yet: the first sync has not finished", "no-library")
        etag = '"%x-%x"' % (int(st.st_mtime * 1000), st.st_size)
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.cors()
            self.send_header("ETag", etag)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        with open(p, "rb") as f:
            body = f.read()
        extra = {"ETag": etag, "Vary": "Accept-Encoding"}
        if "gzip" in self.headers.get("Accept-Encoding", ""):
            body = gzip.compress(body, 6)
            extra["Content-Encoding"] = "gzip"
        self.send(200, body, extra=extra)

    def read_body(self) -> bytes:
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_UPLOAD:
            raise AuthError(413, "Upload too large")
        return self.rfile.read(n) if n else b""

    def _post(self):
        r = self.route()
        if r == "/api/heroic":
            if not UPLOAD_TOKEN:
                return self.error(403, "Uploads are off: GAMES_UPLOAD_TOKEN is not set", "upload-off")
            ip = self.client_address[0]
            if throttled(ip):
                return self.error(429, "Too many failed uploads, wait a minute")
            if not hmac.compare_digest(bearer(self.headers).encode(), UPLOAD_TOKEN.encode()):
                _fails.setdefault(ip, []).append(time.time())
                return self.error(401, "Wrong upload token")
            body = self.read_body()
            if body[:3] == b"\xef\xbb\xbf":
                body = body[3:]
            try:
                data = clean_heroic(json.loads(body.decode("utf-8")))
            except (ValueError, UnicodeDecodeError) as e:
                return self.error(400, f"Invalid export: {e}")
            write_atomic("heroic_library.json", json.dumps(data, ensure_ascii=False).encode())
            JOBS.soon("sync", 60)
            log(f"heroic: {data['game_count']} entries received")
            return self.json(202, {"received": data["game_count"], "sync": "within a minute"})
        if r == "/api/play":
            return self.play()
        if not r.startswith("/api/"):
            return self.error(404, "Not found")
        authenticate(self)
        if r == "/api/sync":
            self.read_body()
            job = "free" if "free" in (urlsplit(self.path).query or "") else "sync"
            if not JOBS.start(job):
                return self.json(409, {"error": "Already running", "code": "running"})
            return self.json(202, {"started": job})
        if r == "/api/links":
            return self.save_link()
        if r == "/api/redeemed":
            return self.redeemed()
        return self.error(404, "Not found")

    def _delete(self):
        r = self.route()
        if not r.startswith("/api/"):
            return self.error(404, "Not found")
        authenticate(self)
        link_id = r.removeprefix("/api/links/")
        if link_id == r or not link_id:
            return self.error(404, "Not found")
        import gaming_links
        gaming_links.delete(link_id)
        return self.json(200, {"deleted": link_id})

    def redeemed(self):
        import gaming_redeemed
        try:
            result = gaming_redeemed.mark(json.loads(self.read_body().decode("utf-8")),
                                          (read_json("free_games.json", {}) or {}).get("items") or [])
        except KeyError:
            return self.error(404, "This game is no longer free", "unknown-item")
        except (ValueError, UnicodeDecodeError) as e:
            return self.error(400, f"Invalid request: {e}")
        return self.json(200, result)

    def save_link(self):
        import gaming_links
        try:
            payload = json.loads(self.read_body().decode("utf-8"))
            link = gaming_links.save(payload)
        except KeyError:
            return self.error(404, "This link no longer exists", "unknown-link")
        except (ValueError, UnicodeDecodeError) as e:
            return self.error(400, f"Invalid link: {e}")
        return self.json(200 if payload.get("id") else 201, link)

    def play(self):
        if not PLAY_TOKEN:
            return self.error(403, "Play reports are off: GAMES_PLAY_TOKEN is not set", "play-off")
        ip = self.client_address[0]
        if throttled(ip):
            return self.error(429, "Too many failed reports, wait a minute")
        if not hmac.compare_digest(bearer(self.headers).encode(), PLAY_TOKEN.encode()):
            _fails.setdefault(ip, []).append(time.time())
            return self.error(401, "Wrong play token")
        import gaming_db_export
        import gaming_own_games
        try:
            result = gaming_own_games.save_play(json.loads(self.read_body().decode("utf-8")))
        except KeyError:
            return self.error(404, "Unknown game: not in own_games.json", "unknown-game")
        except (ValueError, UnicodeDecodeError) as e:
            return self.error(400, f"Invalid report: {e}")
        # Show it at once. Without a first sync there is no library to refresh: the sync adds it then.
        if os.path.exists(path("games_summary.json")):
            with contextlib.redirect_stdout(sys.stderr):
                gaming_db_export.main()
        return self.json(200, result)


def main():
    global JOBS
    drop_privileges()
    os.makedirs(DATA_DIR, exist_ok=True)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    JOBS = Jobs()
    if SCHEDULE:
        threading.Thread(target=JOBS.loop, daemon=True, name="scheduler").start()
    if AUTH not in ("homeassistant", "none"):
        log(f"Unknown GAMES_AUTH={AUTH!r}, refusing to start")
        sys.exit(2)
    if AUTH == "homeassistant" and not HA_URL:
        log("Warning: GAMES_HA_URL is not set, every signed-in request fails")
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    srv.daemon_threads = True
    log(f"games-api {VERSION} on :{PORT}, auth {AUTH}, data {DATA_DIR}, schedule {'on' if SCHEDULE else 'off'}")
    srv.serve_forever()


if __name__ == "__main__":
    main()
