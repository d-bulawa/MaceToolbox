# CLAUDE.md · Mace Music TV (`tv-app/`)

Android TV app (Kotlin, no UI library, minSdk 26). Test version for Dennis' Sony Bravia 7 II: does a visualizer that reacts to the real sound run without stutter? The TV is a normal Music Assistant player, picked and controlled in Mace Music. No second app on the phone, no menu to use on the TV.

## Parts

- `core/` pure JVM, testable without Android: `Noise.kt` (`Noise_KKpsk2_25519_AESGCM_SHA256`, responder), `Session.kt` (one Sendspin connection, spec 1.0.0-rc2 as in aiosendspin 14 / Music Assistant 2.11), `TimeFilter.kt` (clock sync), `PcmQueue.kt`, `SyncWriter.kt` (every frame at its server timestamp; snaps large errors, drops/repeats single frames for drift), `Analyzer.kt` (48 bands every 10 ms, bass hits with look-ahead, `Timeline` by server time).
- `app/`: `PlayerService` (foreground service: connection, volume, audio focus, brings the picture to the front), `AudioOut` (AudioTrack thread), `Engine` (shared state, analysis thread), `Discovery` (mDNS), `VizView` (OpenGL ES 3), `MainActivity` (idle screen, title, stats, remote keys).
- `e2e/sendspin_server.py` plays generated music with the same library Music Assistant uses; `e2e/emulator.sh` drives the app in the emulator.

## Decisions

- **PCM 48 kHz/16 bit only:** the server resamples, no decoder on the TV. About 20 s are buffered, so network hiccups do not reach sound or picture.
- **Client-initiated connection** (`_sendspin-server._tcp`, port 8927), because a typed address then works where mDNS does not.
- **Unpaired access** (guest): Music Assistant 2.11 approves such players by itself. Pairing (`pairing_psk`) is not implemented; the server library logs that as non-compliant and tolerates it (option "allow legacy clients", on by default). Implement it before that tolerance ends.
- **Beat:** Music Assistant's `beat` events exist only with its Smart Fades analysis; otherwise the bass hits from the samples. Spectrum always comes from the samples.
- **No stutter:** the drawing thread only looks values up; analysis runs seconds ahead on its own thread. Surface at most 1080p, falls to 720p/540p after 5 bad seconds. Down on the remote shows missed frames.
- **Opening by itself** needs "display over other apps" (`SYSTEM_ALERT_WINDOW`), the only exemption for starting an activity from the background. targetSdk stays 33: from 34 on `ACQUIRE_CAUSES_WAKEUP` is ignored without the special permission `TURN_SCREEN_ON` (Android 14 `PowerManagerService`), 35 also forbids starting a mediaPlayback service at boot.
- **Remote:** OK pause/play, up (or the subtitle key) lyrics, down stats, left/right picture offset; a key legend shows for 6 s after a start or key and all the time while paused. A pause ends the Sendspin stream, so `Engine.paused` = something ran before + the track stands still (speed 0); 10 minutes later the idle screen comes back.
- **Lyrics** (`findLyrics` in `core/MusicAssistant.kt`, `core/Lyrics.kt`, `LyricsView`), Dennis' rule: **the lyrics in the music file come first; search online only when the file has none.** Sendspin carries no lyrics, so the TV asks Music Assistant's API (`POST http://<server>:8095/api`): `player_queues/all`, the queue item whose title is the one Sendspin shows (no player id needed, also right in groups), then `metadata/get_track_lyrics`, which reads the file (tag or `.lrc` beside it) first and Music Assistant's own lyrics services after that. Only when that answers "none" does lrclib.net get title and artist. Times from lrclib only from a version within 3 s of the song's length; plain text scrolls with the song. Not signed in or Music Assistant unreachable: lrclib, with a note on screen that the file was not looked at.
- **Sign-in** on the start screen ("Use Lyrics from My Music Files"): name and password → `auth/login`, then `auth/token/create` (valid one year, listed as "Mace Music TV" in the account), the password is not stored; empty name = an access token. The token (prefs `ma-token`) only goes to the address it was made at (`ma-base`), and only while the music comes from the same host. A 401/403 forgets it, the start screen offers the sign-in again. Join codes are no way in: Music Assistant makes them for guest accounts only.
- **TV off:** the wake lock turns the panel on while the connection lives in standby (Sony: "Remote start" on); after a real sleep the app reconnects at once on screen on. If the TV drops the network, only the way through Home Assistant works: Music Assistant can switch the TV on through a Home Assistant power control ("cuts the power of this player" keeps it selectable); see the handbook.
- `app/test.keystore` is a public test key, only so that updates install over each other. Use a private key (GitHub secret) before the app is more than a test; that needs one uninstall.

## Build and test

No Android SDK in the cloud container (`dl.google.com` is blocked there): `gradle -PcoreOnly :core:test` runs the core tests; with `SENDSPIN_E2E=127.0.0.1:8927` and the test server running also the end-to-end test. The APK is built, linted and run in the emulator by `.github/workflows/tv-app.yml`. On `main` it publishes the release `tv-<versionName>`: raise `versionCode` and `versionName` in `app/build.gradle.kts` with every change that should reach the TV. Texts: English in `values/`, German in `values-de/`.

## Unverified

Checked by Dennis on the Bravia 7 II with a real Music Assistant (0.1.0, 2026-12-22): plays, no stutter, title and artist. Open: turning on from standby, volume with a soundbar (`isVolumeFixed`), lyrics and pause on the real TV and server. The API calls were written from the source of Music Assistant 2.11.1 and tested only against stand-ins (`MusicAssistantTest`, `e2e/sendspin_server.py --remote`). The emulator draws in software, so its frame rate says nothing about the TV.

## Version

- 0.3.0 Lyrics from the music file through Music Assistant (sign-in on the start screen), lrclib.net only when the file has none.
- 0.2.0 OK pauses, lyrics (up), stats moved to down, wakes the TV, reconnects at once after sleep, a seek no longer counts as a sound dropout.
- 0.1.0 First test version: player, one visualizer (rings), stats, picture offset.
