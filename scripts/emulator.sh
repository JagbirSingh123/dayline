#!/usr/bin/env bash
# Installs the test build on an emulator and checks what only a phone can show. Results go to out/.
set -u; export TZ=Asia/Kolkata; mkdir -p out; fail=0
shot(){ adb exec-out screencap -p > "out/$1.png"; }
say(){ echo "$1" | tee -a out/result.txt; }
ok(){ if eval "$2"; then say "PASS  $1"; else say "FAIL  $1"; fail=1; fi; }
state(){ adb shell run-as app.dayline cat files/state 2>/dev/null; }
seed(){ adb shell am broadcast --include-stopped-packages -n app.dayline/.SeedReceiver --es "$1" "$2" >/dev/null; }
ringing(){ adb shell dumpsys activity services app.dayline | grep -q "isForeground=true"; }
tap(){ for _ in 1 2 3 4 5; do adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; xy=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -iE "text=\"$1\"" | head -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/'); set -- "$1"; if [ -n "$xy" ]; then read -r a b c d <<<"$xy"; adb shell input tap $(((a+c)/2)) $(((b+d)/2)); return 0; fi; sleep 2; done; return 1; }

adb wait-for-device; until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done; sleep 15
adb root >/dev/null; sleep 4; adb wait-for-device; adb shell setprop persist.sys.timezone Asia/Kolkata; adb shell settings put global stay_on_while_plugged_in 0; adb logcat -c
adb install -r -g android/app/build/outputs/apk/debug/app-debug.apk; adb shell dumpsys deviceidle whitelist +app.dayline >/dev/null
adb shell am start -W -n app.dayline/.MainActivity; sleep 12; shot 01-setup
seed state "$(node scripts/seed.mjs state)"; sleep 8; adb shell am force-stop app.dayline; adb shell am start -W -n app.dayline/.MainActivity; sleep 8; shot 02-today
ok "state saved by the web code" '[ "$(state | grep -c EEE210)" -ge 1 ]'
ok "plan written" 'adb shell run-as app.dayline cat files/plan | grep -q "\"alarms\":\[{"'
ok "next alarm registered with the phone" 'adb shell dumpsys alarm | grep -A3 "Next alarm clock" | grep -q "20"'
adb shell am start -n app.dayline/.MainActivity --es r alarm >/dev/null; sleep 4; shot 03-alarm
adb shell input keyevent HOME; sleep 2; adb shell am start -a android.intent.action.ASSIST -n app.dayline/.QuickActivity >/dev/null; sleep 6; adb shell input text "Buy%ssolder%stomorrow"; sleep 3; shot 04-quick
adb shell input keyevent ENTER; sleep 5; ok "task added from the quick box" 'state | grep -q "Buy solder"'
adb shell am start -n app.dayline/.WidgetPreview >/dev/null; sleep 4; shot 05-widget

say "-- alarm on a locked phone, then attendance"
adb shell input keyevent HOME; seed plan "$(node scripts/seed.mjs plan 30 75)"; sleep 2; adb shell input keyevent SLEEP; sleep 36; shot 06-ringing
ok "alarm is ringing" ringing; ok "screen turned on" 'adb shell dumpsys power | grep -q "mWakefulness=Awake"'; ok "alarm sound is playing" 'adb shell dumpsys audio | grep -qE "state:started.*USAGE_ALARM|USAGE_ALARM.*state:started"'
tap "I.m awake" || say "could not find the button"; sleep 6; shot 07-morning; ok "alarm stopped" '! ringing'; ok "waking was logged" 'state | grep -q "\"wakeLog\":\[{"'
tap "Close"; sleep 2; adb shell input keyevent WAKEUP; adb shell wm dismiss-keyguard; sleep 30; adb shell cmd statusbar expand-notifications; sleep 3; shot 08-attendance
tap "Attended" || say "could not find the button"; sleep 8; ok "attendance marked from the notification" 'state | grep -q "|EEE210\":\"P\""'; adb shell cmd statusbar collapse

say "-- snooze"
seed plan "$(node scripts/seed.mjs plan 12 99999)"; sleep 18; tap "Snooze 5 minutes"; sleep 3; ok "snoozed" '! ringing'; ok "snooze registered" 'adb shell dumpsys alarm | grep -q "app.dayline"'
adb shell run-as app.dayline rm -f /data/user_de/0/app.dayline/shared_prefs/none

say "-- restart, before the first unlock"
adb shell locksettings set-pin 1234 >/dev/null; seed plan "$(node scripts/seed.mjs plan 150 99999)"; sleep 3; adb reboot; adb wait-for-device; until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done
for _ in $(seq 1 40); do ringing && break; sleep 5; done; sleep 3; shot 09-after-restart; ok "alarm rings before the phone is unlocked" ringing
adb logcat -d > out/logcat.txt; grep -E "FATAL EXCEPTION|AndroidRuntime|chromium.*(Error|ERROR:CONSOLE)|Uncaught" -A12 out/logcat.txt | grep -A12 -iE "dayline|CONSOLE" | head -80 > out/errors.txt; rm out/logcat.txt
ok "no crash" '! grep -q "Process: app.dayline" out/errors.txt'
exit $fail
