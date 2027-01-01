set -u; ADB=$(command -v adb); adb(){ timeout 60 "$ADB" "$@"; }; D=/data/data/app.dayline
for _ in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 4; done; sleep 12
adb root; sleep 6
for v in 9 20; do
  echo "######## v$v"; adb uninstall app.dayline >/dev/null 2>&1; adb install -r -g v$v.apk; adb logcat -c; adb shell am start -W -n app.dayline/.MainActivity | grep -E "Launch|Total"
  for k in $(seq 1 15); do sleep 2; echo "$((k*2))s pid=$(adb shell pidof app.dayline | tr -d '\r') top=$(adb shell dumpsys activity activities | grep -m1 topResumed | grep -oE '[a-z.]+/[A-Za-z.]+')"; done
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -oE 'text="[^"]{2,90}"' | head -12
  adb logcat -d > l.txt; grep -E "AndroidRuntime|FATAL|F DEBUG|am_crash|Force finishing|Process app.dayline|Killing .*dayline|has died|CONSOLE|lowmemory|Dayline" l.txt | cut -c1-260 | head -60; grep -A25 "FATAL EXCEPTION" l.txt | cut -c1-220 | head -40
done
