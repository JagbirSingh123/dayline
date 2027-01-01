set -u; ADB=$(command -v adb); adb(){ timeout 60 "$ADB" "$@"; }; D=/data/data/app.dayline
for _ in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 4; done; sleep 12
adb root; sleep 6; adb install -r -g old.apk; adb shell date
show(){ echo "== $1"; adb shell cat $D/shared_prefs/app.xml; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -oE 'text="[^"]{2,90}"' | head -14; }
tap(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; xy=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -E "(text|content-desc)=\"$1" | tail -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/'); [ -n "$xy" ] || { echo "no $1"; return 1; }; read -r a b c d <<<"$xy"; adb shell input tap $(((a+c)/2)) $(((b+d)/2)); sleep 3; }
adb shell am start -W -n app.dayline/.MainActivity; sleep 30; show "30 s after first start"
tap Continue; tap "Do this later"; tap Continue; tap "Finish"; show "after setup"
adb shell input keyevent HOME; sleep 2; adb shell am start -W -n app.dayline/.MainActivity; sleep 8; show "opened again"
adb shell am force-stop app.dayline; adb shell am start -W -n app.dayline/.MainActivity; sleep 10; show "restarted"
tap Update; sleep 14; show "after Update"; adb shell dumpsys activity activities | grep -E "topResumed"; tap Update; sleep 15; adb shell dumpsys package app.dayline | grep versionCode; adb logcat -d | grep -iE "PackageInstaller|dayline.*(denied|BAL|blocked)|Background activity" | tail -15 | cut -c1-300
adb shell am start -W -n app.dayline/.MainActivity; sleep 10; show "end"; adb shell ls -l $D/files
