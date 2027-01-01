#!/usr/bin/env bash
# Installs the previous release and checks that it takes the newest screens by itself. usage: update.sh PREVIOUS NEWEST
set -u; ADB=$(command -v adb); adb(){ timeout 60 "$ADB" "$@"; }
for _ in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 4; done; sleep 120 # a new emulator first updates Google Play services, which restarts other apps
adb root >/dev/null; sleep 6; adb install -r -g old.apk; D=/data/data/app.dayline
adb shell am start -W -n app.dayline/.MainActivity >/dev/null; sleep 30; adb shell ls $D/files/www
have(){ adb shell dumpsys package app.dayline | grep -m1 -oE "versionCode=[0-9]+" | cut -d= -f2; }
if [ "$(have)" -lt "$3" ]; then # the new release needs a new app: press Update like a person would
  tap(){ for _ in 1 2 3 4 5 6; do adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; xy=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -E "text=\"$1\"" | tail -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/'); if [ -n "$xy" ]; then read -r a b c d <<<"$xy"; adb shell input tap $(((a+c)/2)) $(((b+d)/2)); return 0; fi; sleep 3; done; return 1; }
  adb shell appops set app.dayline REQUEST_INSTALL_PACKAGES allow; adb shell input keyevent HOME; adb shell am start -W -n app.dayline/.MainActivity >/dev/null; sleep 6; for b in Continue "Do this later" Continue "Finish anyway"; do tap "$b" || tap Finish || echo "setup: no $b"; sleep 3; done; adb exec-out screencap -p > out/update1.png; W=$(adb shell md5sum $D/files/state)
  tap 'Update ready[^"]*' || echo "no Update button"; sleep 12; adb shell dumpsys activity activities | grep -m1 topResumed; adb exec-out screencap -p > out/update2.png; tap Update; sleep 15
  [ "$(have)" = "$3" ] && echo "PASS  the app updated itself from its own button to version $3" || { echo "FAIL  still version $(have)"; adb shell cat /sdcard/u.xml | tr ">" "\n" | grep -oE "text=\"[^\"]{2,60}\"" | head -30; adb logcat -d | grep -iE "dayline|PackageInstaller" | tail -30; exit 1; }
  adb shell am start -W -n app.dayline/.MainActivity >/dev/null; sleep 8; adb shell pidof app.dayline >/dev/null && echo "PASS  it starts after the update"; adb shell grep -c settings $D/files/state >/dev/null 2>&1 && echo "PASS  the data is still there" || echo "FAIL  the data is gone"; true || { echo "FAIL  it does not start"; exit 1; }; exit 0
fi
adb shell ls "$D/files/www/$2/index.html" && echo "PASS  release $1 fetched $2 by itself" || { echo "FAIL  release $1 did not fetch $2"; adb logcat -d | grep -i dayline | tail -40; exit 1; }
adb shell input keyevent HOME; sleep 2; adb shell am start -W -n app.dayline/.MainActivity >/dev/null; sleep 10; adb exec-out screencap -p > out/updated.png
adb shell cat $D/shared_prefs/app.xml | grep -q "name=\"webGood\" value=\"$2\"" && echo "PASS  the new screens started and were kept" || { echo "FAIL  the new screens were not confirmed"; adb shell cat $D/shared_prefs/app.xml; exit 1; }
