"""Testserver für die TV-App: die Sendspin-Bibliothek, die auch Music Assistant benutzt, mit
selbst erzeugter Musik (120 bpm). Kein Music Assistant, keine echten Daten.

    pip install "aiosendspin[server]==14.0.0" numpy pillow
    python e2e/sendspin_server.py --port 8927 --seconds 60 [--beats] [--report out.json]

Schaltet den Client frei wie Music Assistant (Gastzugang), spielt, springt einmal (stream/clear),
stellt Lautstärke und prüft die Rückmeldungen. Exit 1, wenn kein Client kam oder etwas fehlt.
"""
import argparse, asyncio, json, re, sys, urllib.parse, urllib.request

import numpy as np
from aiohttp import web
from PIL import Image, ImageDraw
from aiosendspin.models.visualizer import BeatAvailability, BeatTiming
from aiosendspin.noise.keys import Identity
from aiosendspin.noise.trust_store import InMemoryServerPairingStore
from aiosendspin.models import MediaCommand
from aiosendspin.server import AudioFormat, SendspinServer
from aiosendspin.server.roles.controller.events import ControllerPauseEvent, ControllerPlayEvent
from aiosendspin.server.roles.metadata.state import Metadata

RATE = 48_000
BEAT_US = 500_000


def music(start: int, n: int) -> bytes:
    t = (start + np.arange(n)) / RATE
    k = t % 0.5
    bar = np.floor(t / 2) % 4
    root = np.choose(bar.astype(int), [55.0, 65.4, 49.0, 73.4])
    v = 0.6 * np.exp(-k * 14) * np.sin(2 * np.pi * (50 * k + 2 * (1 - np.exp(-k * 30))))
    v += 0.16 * np.sin(2 * np.pi * root * t) * np.minimum(1, k * 8)
    for m, a in ((4, 0.09), (5, 0.07), (6, 0.07), (8, 0.05)):
        v += a * np.sin(2 * np.pi * root * m * t) * (0.6 + 0.4 * np.sin(2 * np.pi * t / 4))
    h = t % 0.25
    v += 0.10 * np.exp(-h * 70) * np.random.default_rng(start).uniform(-1, 1, n)
    v += 0.05 * np.exp(-(t % 0.125) * 25) * np.sin(2 * np.pi * root * (16 + 4 * np.floor(t * 8) % 12) * t)
    s = (np.clip(v, -1, 1) * 30000).astype("<i2")
    return np.repeat(s, 2).tobytes()


def real_song() -> tuple[str, str, int, int] | None:
    """Ein gemeinfreies Lied mit Zeiten bei lrclib, damit der Liedtext der App gegen den echten Dienst läuft.
    (Titel, Interpret, Länge ms, erste Zeile ms); None, wenn der Dienst nicht antwortet."""
    try:
        q = urllib.parse.urlencode({"track_name": "Amazing Grace"})
        with urllib.request.urlopen(f"https://lrclib.net/api/search?{q}", timeout=10) as r:
            for s in json.load(r):
                m = re.search(r"\[(\d+):(\d+)\.(\d+)\] ?\w", s.get("syncedLyrics") or "")
                if m and s["trackName"].strip().lower() == "amazing grace" and s["duration"] > 90:
                    return s["trackName"], s["artistName"], int(s["duration"] * 1000), (int(m[1]) * 60 + int(m[2])) * 1000
    except Exception as e:  # noqa: BLE001
        print("lrclib:", e, flush=True)
    return None


FILE_SONG = "Song With Lyrics in the File"


async def fake_music_assistant(now: dict, asked: list[str]) -> None:
    """Die paar API-Befehle von Music Assistant (Port 8095), die die App für den Liedtext aus der Datei nutzt.
    Antworten nach dem Quelltext von 2.11.1; Anmeldung mit tester/secret."""
    async def api(req: web.Request) -> web.Response:
        m = await req.json()
        cmd, args, who = m["command"], m.get("args") or {}, req.headers.get("Authorization")
        asked.append(cmd)
        print("api:", cmd, flush=True)
        if cmd == "auth/login":
            ok = args.get("username") == "tester" and args.get("password") == "secret"
            return web.json_response({"success": True, "access_token": "short"} if ok else {"success": False, "error": "wrong"})
        if who == "Bearer short" and cmd in ("auth/token/create", "auth/logout"):
            return web.json_response("long" if cmd == "auth/token/create" else None)
        if who != "Bearer long":
            return web.json_response({"message_id": "tv", "error_code": 20}, status=401)
        if cmd == "player_queues/all":
            item = {"media_type": "track", "name": now["title"], "version": ""}
            return web.json_response([{"queue_id": "tv", "state": "playing", "current_item": {"media_item": item}}])
        if cmd == "metadata/get_track_lyrics":
            lrc = "\n".join(f"[{t // 60:02}:{t % 60:02}.00]Line at {t} seconds, from the file" for t in range(0, 240, 4))
            return web.json_response([None, lrc if args["track"]["name"] == FILE_SONG else None])
        return web.json_response({"error_code": 1}, status=400)

    app = web.Application()
    app.router.add_post("/api", api)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "0.0.0.0", 8095).start()


def cover() -> Image.Image:
    im = Image.new("RGB", (640, 640), (30, 18, 60))
    d = ImageDraw.Draw(im)
    for i in range(12):
        d.ellipse((60 + i * 22, 60 + i * 22, 580 - i * 22, 580 - i * 22), fill=(255 - i * 12, 110 + i * 6, 40 + i * 14))
    return im


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8927)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--seconds", type=float, default=60)
    ap.add_argument("--wait", type=float, default=60)
    ap.add_argument("--delay", type=float, default=4, help="Pause zwischen Verbindung und Musik")
    ap.add_argument("--beats", action="store_true")
    ap.add_argument("--remote", action="store_true", help="Pause/Weiter von der Fernbedienung erwarten, Liedtext erst aus der Datei, nach der Pause echtes Lied ohne Text in der Datei")
    ap.add_argument("--report")
    a = ap.parse_args()

    server = SendspinServer(asyncio.get_running_loop(), Identity.generate(), "Test Server", pairing_store=InMemoryServerPairingStore())
    await server.start_server(port=a.port, host=a.host, advertise_addresses=[])
    now, asked = {"title": ""}, []
    if a.remote:
        await fake_music_assistant(now, asked)
    print("waiting for the TV app", flush=True)
    report = {}
    client = None
    for _ in range(int(a.wait * 10)):
        await asyncio.sleep(0.1)
        client = next((c for c in server.connected_clients if c.info_or_none), None)
        if client:
            break
    if client is None:
        print("no client", flush=True)
        return 1
    info = client.info
    assert info.unpaired_access.enabled
    await server.approve_unpaired(client.client_id)
    report["name"] = info.name
    report["roles"] = client.negotiated_role_ids
    print("client", report, flush=True)
    await asyncio.sleep(max(4, a.delay))   # Uhrenabgleich und erster client/state

    group = client.group
    print("play", flush=True)
    meta = group.group_role("metadata")
    song = real_song() if a.remote else None
    title, artist, length = FILE_SONG if a.remote else "Test Pattern", "Mace Toolbox", 240_000
    report["song"] = song[0] if song else None
    begin = 0

    def tell(progress: int, speed: int) -> None:
        now["title"] = title
        meta.set_metadata(Metadata(title=title, artist=artist, album="120 bpm",
                                   track_duration=length, track_progress=progress, playback_speed=speed))

    tell(begin, 1000)
    wish = {"playing": True}
    report["pause"] = report["resume"] = 0
    group.group_role("controller").set_supported_commands([MediaCommand.PLAY, MediaCommand.PAUSE])

    def on_event(_group, event) -> None:
        if isinstance(event, (ControllerPlayEvent, ControllerPauseEvent)):
            wish["playing"] = isinstance(event, ControllerPlayEvent)
            report["resume" if wish["playing"] else "pause"] += 1
            print("remote:", "play" if wish["playing"] else "pause", flush=True)

    group.add_event_listener(on_event)
    await group.group_role("artwork").set_album_artwork(cover())
    viz = group.group_role("visualizer")
    viz.set_beat_availability(BeatAvailability.PENDING if a.beats else BeatAvailability.UNAVAILABLE)
    stream = group.start_stream()
    fmt = AudioFormat(RATE, 16, 2)
    pos = 0
    step = RATE // 10
    t_end = asyncio.get_running_loop().time() + a.seconds
    seeked = loud = False
    sent_beats = False
    while asyncio.get_running_loop().time() < t_end:
        if not wish["playing"]:
            at = begin + pos * 1000 // RATE - 7000
            await group.stop()
            tell(at, 0)
            while not wish["playing"] and asyncio.get_running_loop().time() < t_end:
                await asyncio.sleep(0.1)
            if song:                            # weiter mit einem Lied, dessen Datei keinen Text hat
                title, artist, length, first = song
                begin, pos = max(0, first - 4000), 0
                at = begin
                song = None
            tell(at, 1000)
            stream = group.start_stream()
            continue
        stream.prepare_audio(music(pos, step), fmt)
        start = await stream.commit_audio()
        if a.beats and not sent_beats:
            sent_beats = True
            for r in client.active_roles:
                if r.role_family == "visualizer":
                    r.set_tracks_downbeats(tracks=True)
            viz.append_beat_schedule([BeatTiming(start + i * BEAT_US, i % 4 == 0) for i in range(int(a.seconds * 2) + 40)])
        pos += step
        if not a.remote and not seeked and asyncio.get_running_loop().time() > t_end - a.seconds / 2:
            seeked = True
            stream.clear()
            pos = 60 * RATE
            print("seek", flush=True)
        if not loud and asyncio.get_running_loop().time() > t_end - a.seconds / 2:
            loud = True
            next(r for r in client.active_roles if r.role_family == "player").set_player_volume(37)
        await stream.sleep_to_limit_buffer(8_000_000)
    player = next(r for r in client.active_roles if r.role_family == "player")
    report["volume"] = player.get_player_volume()
    report["connected"] = client.is_connected
    await group.stop()
    await asyncio.sleep(1)
    report["connected_after_stop"] = client.is_connected
    print(json.dumps(report, default=str), flush=True)
    if a.report:
        open(a.report, "w").write(json.dumps(report, default=str))
    await server.close()
    # Fernseher haben grobe Lautstärkestufen (der Emulator 15) und melden die Stufe, die wirklich gilt
    remote_ok = not a.remote or (report["pause"] == 1 and report["resume"] == 1
                                 and "auth/token/create" in asked and asked.count("metadata/get_track_lyrics") >= 1)
    return 0 if abs(report["volume"] - 37) <= 4 and report["connected_after_stop"] and remote_ok else 1


sys.exit(asyncio.run(main()))
