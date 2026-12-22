"""Testserver für die TV-App: die Sendspin-Bibliothek, die auch Music Assistant benutzt, mit
selbst erzeugter Musik (120 bpm). Kein Music Assistant, keine echten Daten.

    pip install "aiosendspin[server]==14.0.0" numpy pillow
    python e2e/sendspin_server.py --port 8927 --seconds 60 [--beats] [--report out.json]

Schaltet den Client frei wie Music Assistant (Gastzugang), spielt, springt einmal (stream/clear),
stellt Lautstärke und prüft die Rückmeldungen. Exit 1, wenn kein Client kam oder etwas fehlt.
"""
import argparse, asyncio, json, sys

import numpy as np
from PIL import Image, ImageDraw
from aiosendspin.models.visualizer import BeatAvailability, BeatTiming
from aiosendspin.noise.keys import Identity
from aiosendspin.noise.trust_store import InMemoryServerPairingStore
from aiosendspin.server import AudioFormat, SendspinServer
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
    ap.add_argument("--report")
    a = ap.parse_args()

    server = SendspinServer(asyncio.get_running_loop(), Identity.generate(), "Test Server", pairing_store=InMemoryServerPairingStore())
    await server.start_server(port=a.port, host=a.host, advertise_addresses=[])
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
    meta.set_metadata(Metadata(title="Test Pattern", artist="Mace Toolbox", album="120 bpm",
                               track_duration=240_000, track_progress=0, playback_speed=1000))
    await group.group_role("artwork").set_album_artwork(cover())
    viz = group.group_role("visualizer")
    viz.set_beat_availability(BeatAvailability.PENDING if a.beats else BeatAvailability.UNAVAILABLE)
    stream = group.start_stream()
    fmt = AudioFormat(RATE, 16, 2)
    pos = 0
    step = RATE // 10
    t_end = asyncio.get_running_loop().time() + a.seconds
    seeked = False
    sent_beats = False
    while asyncio.get_running_loop().time() < t_end:
        stream.prepare_audio(music(pos, step), fmt)
        start = await stream.commit_audio()
        if a.beats and not sent_beats:
            sent_beats = True
            for r in client.active_roles:
                if r.role_family == "visualizer":
                    r.set_tracks_downbeats(tracks=True)
            viz.append_beat_schedule([BeatTiming(start + i * BEAT_US, i % 4 == 0) for i in range(int(a.seconds * 2) + 40)])
        pos += step
        if not seeked and asyncio.get_running_loop().time() > t_end - a.seconds / 2:
            seeked = True
            stream.clear()
            pos = 60 * RATE
            print("seek", flush=True)
            player = next(r for r in client.active_roles if r.role_family == "player")
            player.set_player_volume(37)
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
    return 0 if abs(report["volume"] - 37) <= 4 and report["connected_after_stop"] else 1


sys.exit(asyncio.run(main()))
