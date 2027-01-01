#!/usr/bin/env bash
# Installs the previous release and checks that it takes the newest screens by itself. usage: update.sh PREVIOUS NEWEST
set -u; ADB=$(command -v adb); adb(){ timeout 60 "$ADB" "$@"; }
for _ in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 4; done; sleep 12
adb root >/dev/null; sleep 6; adb install -r -g old.apk; D=/data/data/app.dayline
adb shell am start -W -n app.dayline/.MainActivity >/dev/null; sleep 30; adb shell ls $D/files/www
adb shell ls "$D/files/www/$2/index.html" && echo "PASS  release $1 fetched $2 by itself" || { echo "FAIL  release $1 did not fetch $2"; adb logcat -d | grep -i dayline | tail -40; exit 1; }
adb shell input keyevent HOME; sleep 2; adb shell am start -W -n app.dayline/.MainActivity >/dev/null; sleep 10; adb exec-out screencap -p > out/updated.png
adb shell cat $D/shared_prefs/app.xml | grep -q "name=\"webGood\" value=\"$2\"" && echo "PASS  the new screens started and were kept" || { echo "FAIL  the new screens were not confirmed"; adb shell cat $D/shared_prefs/app.xml; exit 1; }
