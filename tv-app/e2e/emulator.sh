#!/usr/bin/env bash
# Läuft im Android-Emulator (siehe .github/workflows/tv-app.yml): Adresse über die Oberfläche eingeben,
# zur Startseite gehen, Musik starten und prüfen, dass die App von selbst nach vorn kommt, spielt und
# Lautstärke übernimmt. Bilder und Protokoll landen in $OUT.
set -eu
APK=$1; OUT=$2; mkdir -p "$OUT"
top() { adb shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity|ResumedActivity" | head -1; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }

adb install -r "$APK"
adb shell appops set tv.mace.app SYSTEM_ALERT_WINDOW allow
adb logcat -c
python e2e/sendspin_server.py --host 0.0.0.0 --wait 120 --delay 25 --seconds 50 --report "$OUT/server.json" > "$OUT/server.log" 2>&1 &
SERVER=$!
adb shell am start -W -n tv.mace.app/.MainActivity
sleep 14; shot 1-search
adb shell input keyevent KEYCODE_DPAD_DOWN; sleep 1
adb shell input keyevent KEYCODE_DPAD_CENTER; sleep 3
adb shell input text 10.0.2.2; sleep 1; shot 2-address
adb shell input keyevent KEYCODE_ENTER; sleep 6
shot 3-ready
adb shell input keyevent KEYCODE_HOME; sleep 2
echo "before: $(top)" | tee "$OUT/top.txt"
for _ in $(seq 60); do grep -q "^play" "$OUT/server.log" && break; sleep 1; done
sleep 9
echo "after: $(top)" | tee -a "$OUT/top.txt"
shot 4-playing
adb shell input keyevent KEYCODE_DPAD_CENTER; sleep 6; shot 5-stats
adb shell dumpsys audio | grep -iE "tv.mace|piid.*started" | head -10 > "$OUT/audio.txt" || true
adb shell cmd media_session volume --stream 3 --get > "$OUT/volume-before.txt" 2>&1 || true
sleep 17; shot 6-after-seek
wait $SERVER && RC=0 || RC=$?
sleep 2; shot 7-ended
adb shell cmd media_session volume --stream 3 --get > "$OUT/volume-after.txt" 2>&1 || true
adb logcat -d > "$OUT/logcat.txt"
grep -E "MaceTV|AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -40 || true
cat "$OUT/server.log" "$OUT/audio.txt" "$OUT/volume-before.txt" "$OUT/volume-after.txt"
[ $RC = 0 ] || { echo "server test failed"; exit 1; }
if grep "before:" "$OUT/top.txt" | grep -q tv.mace.app; then echo "app was still in front after HOME"; exit 1; fi
grep "after:" "$OUT/top.txt" | grep -q tv.mace.app || { echo "app did not open by itself"; exit 1; }
if grep -q "FATAL EXCEPTION" "$OUT/logcat.txt"; then echo "crash"; exit 1; fi
