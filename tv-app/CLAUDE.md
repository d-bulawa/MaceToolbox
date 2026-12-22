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
- **No stutter:** the drawing thread only looks values up; analysis runs seconds ahead on its own thread. Surface at most 1080p, falls to 720p/540p after 5 bad seconds. OK on the remote shows missed frames.
- **Opening by itself** needs "display over other apps" (`SYSTEM_ALERT_WINDOW`), the only exemption for starting an activity from the background. targetSdk stays 34: 35 forbids starting a mediaPlayback service at boot.
- **TV off:** not solved in the app. Music Assistant can switch the TV on through a Home Assistant power control ("cuts the power of this player" keeps it selectable); see the handbook.
- `app/test.keystore` is a public test key, only so that updates install over each other. Use a private key (GitHub secret) before the app is more than a test; that needs one uninstall.

## Build and test

No Android SDK in the cloud container (`dl.google.com` is blocked there): `gradle -PcoreOnly :core:test` runs the core tests; with `SENDSPIN_E2E=127.0.0.1:8927` and the test server running also the end-to-end test. The APK is built, linted and run in the emulator by `.github/workflows/tv-app.yml`. On `main` it publishes the release `tv-<versionName>`: raise `versionCode` and `versionName` in `app/build.gradle.kts` with every change that should reach the TV. Texts: English in `values/`, German in `values-de/`.

## Unverified

Real TV: stutter, picture/sound offset (`PIPELINE_US`), volume with a soundbar (`isVolumeFixed`), staying connected in standby, the overlay setting on Sony's Google TV. Real Music Assistant server: only its library was tested. The emulator draws in software, so its frame rate says nothing about the TV.

## Version

- 0.1.0 First test version: player, one visualizer (rings), stats, picture offset.
