"""
Tests of games-api without network access to Steam/PSN/IGDB:
  python3 -m unittest discover -s games-api/tests -v
Spawns the server twice (auth none, auth homeassistant against a fake HA on localhost), builds a
small games.db and runs the real export (grouping across platforms, FAB assets apart).
"""

import contextlib
import gzip
import json
import os
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
API = os.path.dirname(HERE)


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def request(url, method="GET", body=None, headers=None):
    req = urllib.request.Request(url, method=method, data=body, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


class FakeHA(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        ok = self.path == "/api/" and self.headers.get("Authorization") == "Bearer good-token"
        body = b'{"message": "API running."}' if ok else b"401: Unauthorized"
        self.send_response(200 if ok else 401)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def build_db(data_dir):
    """Run the real schema migration and export against a hand-made library."""
    env = {**os.environ, "GAMES_DATA_DIR": data_dir}
    code = """
import gaming_db_init, gaming_db_export
from gaming_utils import db_connect, upsert_game
gaming_db_init.main()
with db_connect() as conn:
    cur = conn.cursor()
    rows = [
        dict(source="psn", external_id=None, title="Injustice 2", platform="PS4", category="Console", playtime_hours=950.0, last_played="2019-02-17T00:31:47+00:00"),
        dict(source="steam", external_id="627270", title="Injustice\u2122 2", platform="Steam", category="PC", playtime_hours=0.0, last_played=None),
        dict(source="steam", external_id="70", title="Half-Life", platform="Steam", category="PC", playtime_hours=12.0, last_played="2024-01-02T10:00:00+00:00"),
        dict(source="epic", external_id="Abcdefgh0123456789abV1", title="City Kit", platform="Epic", category="PC", playtime_hours=0, last_played=None, kind="asset", kind_detail="Asset \u00b7 Unreal Engine"),
        dict(source="psn", external_id=None, title="Bloodborne", platform="PS4", category="Console", playtime_hours=80, last_played="2020-05-01T00:00:00+00:00"),
        dict(source="psn", external_id=None, title="Bloodborne (GER)", platform="PS4", category="Console", playtime_hours=80, last_played="2020-05-01T00:00:00+00:00"),
    ]
    for r in rows:
        upsert_game(cur, r)
    conn.commit()
gaming_db_export.main()
"""
    subprocess.run([sys.executable, "-c", code], cwd=API, env=env, check=True, capture_output=True)


class ServerCase(unittest.TestCase):
    auth = "none"

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.data = cls.tmp.name
        build_db(cls.data)
        with open(os.path.join(cls.data, "free_games.json"), "w") as f:
            json.dump({"updated": "2026-12-18T10:00:00+00:00", "count": 2, "new_count": 1,
                       "items": [{"id": "epic:a", "title": "A"}, {"id": "steam:b", "title": "B"}],
                       "new_items": [{"id": "epic:a", "title": "A"}], "errors": [], "seen_ids": ["epic:a", "steam:b"]}, f)
        cls.ha = None
        env = {**os.environ, "GAMES_DATA_DIR": cls.data, "GAMES_AUTH": cls.auth, "GAMES_SCHEDULE": "off",
               "GAMES_UPLOAD_TOKEN": "upload-secret", "GAMES_PLAY_TOKEN": "play-secret", "GAMES_ALLOWED_ORIGINS": "http://allowed.test"}
        for k in ("GAMES_STEAM_API_KEY", "GAMES_STEAM_ID", "GAMES_PSN_NPSSO", "GAMES_IGDB_CLIENT_ID", "GAMES_IGDB_CLIENT_SECRET"):
            env.pop(k, None)
        if cls.auth == "homeassistant":
            cls.ha = ThreadingHTTPServer(("127.0.0.1", 0), FakeHA)
            threading.Thread(target=cls.ha.serve_forever, daemon=True).start()
            env["GAMES_HA_URL"] = f"http://127.0.0.1:{cls.ha.server_address[1]}"
        cls.port = free_port()
        env["GAMES_PORT"] = str(cls.port)
        cls.proc = subprocess.Popen([sys.executable, "server.py"], cwd=API, env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        cls.base = f"http://127.0.0.1:{cls.port}"
        for _ in range(50):
            try:
                request(cls.base + "/api/health")
                break
            except OSError:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(5)
        cls.proc.stderr.close()
        if cls.ha:
            cls.ha.shutdown()
        cls.tmp.cleanup()

    def get(self, p, **headers):
        return request(self.base + p, headers=headers)


class OpenServer(ServerCase):
    auth = "none"

    def test_health_lists_missing_credentials(self):
        st, _, body = self.get("/api/health")
        d = json.loads(body)
        self.assertEqual(st, 200)
        self.assertEqual(d["auth"], "none")
        self.assertFalse(d["sources"]["steam"])
        self.assertTrue(d["sources"]["heroic_upload"])

    def test_library_groups_platforms_and_keeps_assets_apart(self):
        st, h, body = self.get("/api/library")
        self.assertEqual(st, 200)
        d = json.loads(body)
        titles = {g["title"]: g for g in d["all_games"]}
        inj = titles["Injustice 2"]
        self.assertEqual(inj["platform"], "Multiple")
        self.assertEqual(sorted(inj["platforms"]), ["PS4", "Steam"])
        self.assertEqual(inj["steam_appid"], "627270")
        # the same game twice on one platform counts once (max, not sum)
        self.assertEqual(titles["Bloodborne"]["playtime_hours"], 80)
        self.assertEqual(d["total_assets"], 1)
        self.assertEqual(d["fab_assets"][0]["title"], "City Kit")
        self.assertNotIn("City Kit", titles)
        # ETag round trip
        st2, _, _ = self.get("/api/library", **{"If-None-Match": h["ETag"]})
        self.assertEqual(st2, 304)

    def test_library_gzip(self):
        st, h, body = self.get("/api/library", **{"Accept-Encoding": "gzip"})
        self.assertEqual(h.get("Content-Encoding"), "gzip")
        self.assertIn("all_games", json.loads(gzip.decompress(body)))

    def test_summary_counts(self):
        st, _, body = self.get("/api/summary")
        d = json.loads(body)
        self.assertEqual(d["total_games"], 3)
        self.assertEqual(d["total_hours"], 1042)   # 950 + 12 + 80
        self.assertEqual(d["free_now"], 2)
        self.assertEqual(d["free_new"], 1)

    def test_free_hides_seen_ids(self):
        d = json.loads(self.get("/api/free")[2])
        self.assertNotIn("seen_ids", d)
        self.assertEqual(len(d["items"]), 2)

    def test_status(self):
        d = json.loads(self.get("/api/status")[2])
        self.assertIn("sync", d)
        self.assertFalse(d["schedule"])

    def test_cors(self):
        st, h, _ = self.get("/api/summary", Origin="http://allowed.test")
        self.assertEqual(h.get("Access-Control-Allow-Origin"), "http://allowed.test")
        st, _, _ = self.get("/api/summary", Origin="http://evil.test")
        self.assertEqual(st, 403)
        st, h, _ = self.get("/api/summary", Origin=self.base)   # same host (gateway)
        self.assertEqual(st, 200)
        self.assertNotIn("Access-Control-Allow-Origin", h)

    def test_heroic_upload(self):
        export = {"updated": "2026-12-19T00:00:00Z", "games": [
            {"title": "Alan Wake", "platform": "Epic", "source": "epic", "external_id": "x1", "playtime_hours": 3.5,
             "kind": "game", "image_url": "https://cdn.example/a.jpg", "secret": "dropped"},
            {"title": "Bad", "platform": "Nintendo"},
            {"title": "Witcher", "platform": "GOG", "image_url": "http://insecure/x.jpg", "kind": "weird"},
        ]}
        body = json.dumps(export).encode()
        st, _, _ = request(self.base + "/api/heroic", "POST", body, {"Authorization": "Bearer wrong", "Content-Type": "application/json"})
        self.assertEqual(st, 401)
        st, _, resp = request(self.base + "/api/heroic", "POST", body, {"Authorization": "Bearer upload-secret", "Content-Type": "application/json"})
        self.assertEqual(st, 202, resp)
        self.assertEqual(json.loads(resp)["received"], 2)
        with open(os.path.join(self.data, "heroic_library.json")) as f:
            saved = json.load(f)
        self.assertNotIn("secret", saved["games"][0])
        self.assertNotIn("image_url", saved["games"][1])
        self.assertNotIn("kind", saved["games"][1])
        self.assertEqual(oct(os.stat(os.path.join(self.data, "heroic_library.json")).st_mode & 0o777), "0o600")
        st, _, _ = request(self.base + "/api/heroic", "POST", b"not json", {"Authorization": "Bearer upload-secret"})
        self.assertEqual(st, 400)


    def test_redeemed(self):
        def post(data):
            return request(self.base + "/api/redeemed", "POST", json.dumps(data).encode())[0]
        free = lambda: json.loads(self.get("/api/free")[2])
        new = lambda: json.loads(self.get("/api/summary")[2])["free_new"]
        self.assertEqual((free()["redeemed"], new()), ([], 1))
        self.assertEqual(post({"id": "epic:a", "redeemed": True}), 200)
        self.assertEqual(post({"id": "epic:a", "redeemed": True}), 200)   # twice is fine
        self.assertEqual((free()["redeemed"], new(), free()["count"]), (["epic:a"], 0, 2))
        self.assertEqual(post({"id": "epic:a", "redeemed": False}), 200)
        self.assertEqual((free()["redeemed"], new()), ([], 1))
        self.assertEqual(post({"id": "epic:gone", "redeemed": True}), 404)
        for bad in ([], {"id": "epic:a"}, {"id": 1, "redeemed": True}, {"id": "epic:a", "redeemed": 1}):
            self.assertEqual(post(bad), 400, bad)

    def test_links(self):
        def post(data):
            st, _, body = request(self.base + "/api/links", "POST", json.dumps(data).encode())
            return st, json.loads(body)
        links = lambda: json.loads(self.get("/api/links")[2])["links"]
        self.assertEqual(links(), [])
        st, one = post({"game": "Half-Life", "url": " https://maps.test/hl?a=1#x ", "label": " Map ", "extra": 1})
        self.assertEqual((st, one["game"], one["url"], one["label"]), (201, "Half-Life", "https://maps.test/hl?a=1#x", "Map"))
        two = post({"game": "Bloodborne", "url": "http://wiki.test/"})[1]
        self.assertEqual(links(), [one, two])
        st, changed = post({"id": one["id"], "url": "https://maps.test/2", "label": ""})
        self.assertEqual((st, changed), (200, {**one, "url": "https://maps.test/2", "label": ""}))
        self.assertEqual(post({"id": "nope", "url": "https://a.test"})[0], 404)
        for bad in ("javascript:alert(1)", "maps.test", "https://", "https://u:p@maps.test", "https://a.test/a b", "https://[x", 7, None):
            self.assertEqual(post({"game": "Half-Life", "url": bad})[0], 400, bad)
        self.assertEqual(post({"url": "https://a.test"})[0], 400)
        self.assertEqual(post([])[0], 400)
        for _ in range(2):   # the second time it is already gone
            self.assertEqual(request(f"{self.base}/api/links/{one['id']}", "DELETE")[0], 200)
        self.assertEqual(links(), [two])
        self.assertEqual(request(self.base + "/api/links", "DELETE")[0], 404)
        self.assertEqual(request(f"{self.base}/api/links/{two['id']}", "DELETE", headers={"Origin": "http://evil.test"})[0], 403)
        # a sync leaves them alone
        subprocess.run([sys.executable, "gaming_db_init.py"], cwd=API, env={**os.environ, "GAMES_DATA_DIR": self.data}, check=True, capture_output=True)
        self.assertEqual(links(), [two])

    def test_zz_own_game(self):   # last: it adds a game to the library
        AUTH = {"Authorization": "Bearer play-secret"}
        def play(*sessions, game="decks"):
            st, _, body = request(self.base + "/api/play", "POST", json.dumps({"game": game, "sessions": sessions}).encode(), AUTH)
            return st, json.loads(body)
        base = {"id": "bbbbbbbb-1", "started": "2026-01-01T10:00:00Z", "last": "2026-01-01T11:00:00Z", "seconds": 1800}
        self.assertEqual(play(base)[1], {"saved": 1, "rejected": 0, "playtime_hours": 0.5, "last_played": "2026-01-01T11:00:00+00:00"})
        before = 0.5
        self.assertEqual(play(base)[1]["playtime_hours"], before)                        # the same report twice
        self.assertEqual(play({**base, "seconds": 60})[1]["playtime_hours"], before)     # an older one, late
        later = {**base, "last": "2026-01-01T12:00:00Z", "seconds": 99999}               # longer than it lasted
        self.assertAlmostEqual(play(later)[1]["playtime_hours"], before + 1.5, places=1)
        ahead = {"id": "cccccccc-1", "started": "2099-01-01T10:00:00Z", "last": "2099-01-01T11:00:00Z", "seconds": 3600}
        self.assertLess(play(ahead)[1]["last_played"], "2098")
        self.assertEqual(play({"id": "x"}, {**base, "seconds": "9"}, {**base, "last": "soon"}, 7)[1]["rejected"], 4)
        self.assertEqual(play(game="nope")[0], 404)
        self.assertEqual(request(self.base + "/api/play", "POST", b"[]", AUTH)[0], 400)
        # in the library at once, with its metadata; a sync keeps both
        def entry():
            return next(g for g in json.loads(self.get("/api/library")[2])["all_games"] if g["title"] == "Decks")
        one = entry()
        self.assertEqual((one["platform"], one["category"], one["source"]), ("Mace", "Browser", "mace"))
        self.assertTrue(one["summary"] and one["genres"] and one["last_played"])
        subprocess.run([sys.executable, "sync.py"], cwd=API, env={**os.environ, "GAMES_DATA_DIR": self.data}, check=True, capture_output=True)
        self.assertEqual(entry(), one)
        with contextlib.closing(sqlite3.connect(os.path.join(self.data, "games.db"))) as db:
            db.execute("UPDATE games SET image_url = 'https://decks.test/c.jpg' WHERE source = 'mace'")
            db.commit()
            play({**base, "id": "dddddddd-1"})   # a change by hand outlives the next report
            self.assertEqual(entry()["image_url"], "https://decks.test/c.jpg")
            self.assertEqual(db.execute("SELECT edited, COUNT(*) FROM games WHERE source = 'mace'").fetchone(), (1, 1))


class HAServer(ServerCase):
    auth = "homeassistant"

    def test_play_needs_token(self):
        for h in ({}, {"Authorization": "Bearer good-token"}, {"Authorization": "Bearer upload-secret"}):
            self.assertEqual(request(self.base + "/api/play", "POST", b"{}", h)[0], 401)
        self.assertEqual(self.get("/api/library", Authorization="Bearer play-secret")[0], 401)

    def test_health_is_open(self):
        self.assertEqual(self.get("/api/health")[0], 200)

    def test_needs_token(self):
        st, _, body = self.get("/api/summary")
        self.assertEqual(st, 401)
        self.assertEqual(json.loads(body)["code"], "no-token")

    def test_links_need_token(self):
        self.assertEqual(self.get("/api/links")[0], 401)
        self.assertEqual(request(self.base + "/api/links", "POST", b"{}")[0], 401)
        self.assertEqual(request(self.base + "/api/links/x", "DELETE")[0], 401)
        self.assertEqual(request(self.base + "/api/redeemed", "POST", b"{}")[0], 401)
        self.assertEqual(self.get("/api/links", Authorization="Bearer upload-secret")[0], 401)

    def test_rejected_token(self):
        st, _, body = self.get("/api/summary", Authorization="Bearer nope")
        self.assertEqual(st, 401)
        self.assertEqual(json.loads(body)["code"], "token-rejected")

    def test_good_token(self):
        st, _, body = self.get("/api/summary", Authorization="Bearer good-token")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body)["total_games"], 3)

    def test_upload_token_is_not_a_sign_in(self):
        st, _, _ = self.get("/api/library", Authorization="Bearer upload-secret")
        self.assertEqual(st, 401)


if __name__ == "__main__":
    unittest.main()
