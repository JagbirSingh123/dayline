#!/usr/bin/env bash
# Installs the test build on an emulator and checks what only a phone can show. Results go to out/.
set -u; ADB=$(command -v adb); adb(){ timeout "${LIMIT:-40}" "$ADB" "$@"; }
# the made-up classes must not cross midnight, so late in India the test uses another zone
H=$((10#$(TZ=Asia/Kolkata date +%H))); if [ $H -ge 20 ] || [ $H -lt 5 ]; then export TZ=America/New_York; else export TZ=Asia/Kolkata; fi; mkdir -p out; fail=0
shot(){ adb exec-out screencap -p > "out/$1.png"; }
say(){ echo "$1" | tee -a out/result.txt; }
ok(){ if eval "$2"; then say "PASS  $1"; else say "FAIL  $1"; fail=1; fi; }
state(){ adb shell run-as app.dayline cat files/state 2>/dev/null; }
seed(){ adb shell am broadcast --include-stopped-packages -n app.dayline/.SeedReceiver --es "$1" "$2" >/dev/null; }
ringing(){ adb shell dumpsys activity services app.dayline | grep -q "isForeground=true"; }
tap(){ for _ in 1 2 3 4 5; do adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; xy=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -iE "text=\"$1\"" | head -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/'); set -- "$1"; if [ -n "$xy" ]; then read -r a b c d <<<"$xy"; adb shell input tap $(((a+c)/2)) $(((b+d)/2)); return 0; fi; sleep 2; done; return 1; }

booted(){ for _ in $(seq 1 "$1"); do [ "$(LIMIT=8 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && return 0; sleep 4; done; return 1; }
booted 90 || { say 'FAIL  the emulator did not start'; "$ADB" devices | tee -a out/result.txt; exit 1; }; sleep 15; say "started after ${SECONDS}s"
adb root >/dev/null; sleep 5; booted 20; adb shell setprop persist.sys.timezone $TZ; adb shell settings put global stay_on_while_plugged_in 0; adb logcat -c
LIMIT=180 adb install -r -g android/app/build/outputs/apk/debug/app-debug.apk; adb shell dumpsys deviceidle whitelist +app.dayline >/dev/null
adb shell am start -W -n app.dayline/.MainActivity; sleep 12; shot 01-setup
held(){ adb shell dumpsys alarm > out/al.txt; sed -n '/pending alarms/,/Removal history/p' out/al.txt | grep -q "app.dayline/.AlarmReceiver"; }
seed state "$(node scripts/seed.mjs state)"; sleep 8
ok "state saved by the web code" '[ "$(state | grep -c EEE210)" -ge 1 ]'
ok "plan written" 'adb shell run-as app.dayline cat files/plan | grep -q "\"alarms\":\[{"'
ok "alarm registered with the phone, app not restarted" held
# after a forced stop: is the alarm there, second by second (1 yes, 0 no)?
for n in 1 2 3 4; do adb shell am force-stop app.dayline; adb shell am start -W -n app.dayline/.MainActivity >/dev/null; t0=$SECONDS; line=""; while [ $((SECONDS-t0)) -lt 22 ]; do held && line="${line}1" || line="${line}0"; sleep 1; done; say "forced stop $n: $line"; ok "alarm is registered after forced stop $n" held; done
shot 02-today; grep -A3 "Next alarm clock info" out/al.txt | tee -a out/result.txt; sed -n '/Removal history/,$p' out/al.txt | grep -iE "dayline|reason|u0a" | head -60 > out/removed.txt; rm out/al.txt
adb shell am start -n app.dayline/.MainActivity --es r alarm >/dev/null; sleep 4; shot 03-alarm
adb shell input keyevent HOME; sleep 2; adb shell am start -a android.intent.action.ASSIST -n app.dayline/.QuickActivity | tee -a out/result.txt; sleep 7; adb shell dumpsys activity activities | grep -E 'ResumedActivity|topResumed' | tee -a out/result.txt; shot 04-quick-open; adb shell input text "Buy%ssolder%stomorrow"; sleep 3; shot 04-quick
adb shell input keyevent ENTER; sleep 6; ok "task added from the quick box" 'state | grep -q "Buy solder"'
adb shell am start -n app.dayline/.WidgetPreview >/dev/null; sleep 4; shot 05-widget

say "-- alarm on a locked phone, then attendance"
adb shell input keyevent HOME; seed plan "$(node scripts/seed.mjs plan 30 99999)"; sleep 2; adb shell input keyevent SLEEP; sleep 36; shot 06-ringing
ok "alarm is ringing" ringing; ok "screen turned on" 'adb shell dumpsys power | grep -q "mWakefulness=Awake"'; ok "alarm sound is playing" 'adb shell dumpsys audio | grep -qE "state:started.*USAGE_ALARM|USAGE_ALARM.*state:started"'
tap "I.m awake" || say "could not find the button"; sleep 6; shot 07-morning; ok "alarm stopped" '! ringing'; ok "waking was logged" 'state | grep -q "\"wakeLog\":\[{"'
tap "Close"; sleep 2; adb shell input keyevent WAKEUP; adb shell wm dismiss-keyguard; seed plan "$(node scripts/seed.mjs plan 99999 15)"; sleep 22; adb shell cmd statusbar expand-notifications; sleep 3; shot 08-attendance
tap "Attended" || say "could not find the button"; sleep 8; ok "attendance marked from the notification" 'state | grep -q "|EEE210\":\"P\""'; adb shell cmd statusbar collapse
adb logcat -d > out/logcat1.txt

say "-- vibrate through three classes in a row"
mode(){ adb shell dumpsys audio | grep -iE "mode \(external\)" | head -1 | tr -d '\r' | sed 's/.*= *//'; }
say "before: $(mode)"; M=$(( 10#$(date +%H)*60 + 10#$(date +%M) + 2 )); E0=$(( $(date +%s)/60*60 + 120 ))
seed state "$(node scripts/seed.mjs row $M)"; adb shell input keyevent SLEEP; while [ "$(date +%s)" -lt $((E0-8)) ]; do sleep 1; done; ok "still ringing before the first class" '[ "$(mode)" = NORMAL ]'
while [ "$(date +%s)" -lt $((E0+10)) ]; do sleep 1; done; bad=0; n=0; while [ "$(date +%s)" -lt $((E0+172)) ]; do [ "$(mode)" = VIBRATE ] || bad=$((bad+1)); n=$((n+1)); sleep 3; done; ok "vibrate for all three classes ($n readings, $bad wrong)" '[ $bad = 0 ]'
while [ "$(date +%s)" -lt $((E0+192)) ]; do sleep 1; done; ok "ringing again after the last class" '[ "$(mode)" = NORMAL ]'

M=$(( 10#$(date +%H)*60 + 10#$(date +%M) + 2 )); E0=$(( $(date +%s)/60*60 + 120 )); seed state "$(node scripts/seed.mjs row $M)"; while [ "$(date +%s)" -lt $((E0+20)) ]; do sleep 1; done; A=$(mode)
seed state "$(node scripts/seed.mjs rowoff $((M-1)))"; sleep 9; ok "sound comes back when the class under way is marked not held ($A, then $(mode))" '[ "$A" = VIBRATE ] && [ "$(mode)" = NORMAL ]'

say "-- class group messages"
adb shell input keyevent HOME; seed state "$(node scripts/seed.mjs chat)"; sleep 6; seed chat '"EE 2Z11"'; sleep 2
adb shell cmd notification allow_listener app.dayline/app.dayline.MessageListener; sleep 4
post(){ seed say "'$1|$2|$3'"; sleep 1; }
adb shell input keyevent SLEEP; sleep 3
post 'EE 2Z11' 'Riya CR' 'Submit EEE216 lab report by 28 January' 1; post 'Family' 'Riya CR' 'Pay the fees by 27 January' 2; post 'EE 2Z11' 'Aman' 'EEE210 quiz on 29 January' 3; post '' 'Riya CR' 'Submit private thing by 28 January'; post 'EE 2Z11 (4 messages)' 'Riya CR' 'EEE250 file submission on 30 January'; post 'EE 2Z11' 'Aman' 'We won 3-0 and CGPA 8.0 is needed' 4; sleep 20
ok "message from the representative became a task" 'state | grep -q "\"title\":\"Submit EEE216 lab report\""'
ok "a count in the group name does not matter" 'state | grep -q "EEE250 file submission"'
ok "private chats are ignored" '! state | grep -q "private thing" && ! adb shell run-as app.dayline cat shared_prefs/app.xml | grep -q "private thing"'
ok "the app still runs after an odd message" 'state | grep -q "\"notices\""'
ok "message from somebody else waits" 'state | grep -q "\"st\":\"new\""'
ok "another group was never stored" '! state | grep -q "Pay the fees" && ! adb shell run-as app.dayline cat files/inbox | grep -q "Pay the fees"'
{ echo "-- listeners"; adb shell dumpsys notification | grep -A12 -iE "live notification listeners|MessageListener" | head -40; echo "-- posted"; adb shell dumpsys notification --noredact | grep -iE "conversationTitle|android.messages|isGroupConversation|pkg=com.android.shell" | head -20; echo "-- prefs"; adb shell run-as app.dayline cat shared_prefs/app.xml; echo "-- inbox"; adb shell run-as app.dayline cat files/inbox; echo; adb logcat -d | grep -iE "hidden page|MessageListener|dayline.*(exception|error)" | tail -20; } >> out/msg.txt 2>&1
adb shell input keyevent WAKEUP; adb shell wm dismiss-keyguard; sleep 2; adb shell cmd statusbar expand-notifications; sleep 2; shot 10-messages; adb shell cmd statusbar collapse

say "-- snooze"
seed plan "$(node scripts/seed.mjs plan 15 99999)"; adb shell input keyevent SLEEP; sleep 22; tap "Snooze 5 minutes"; sleep 3; ok "snoozed" '! ringing'; ok "snooze registered" 'adb shell dumpsys alarm | grep -q "app.dayline"'

say "-- restart, before the first unlock"; adb shell input keyevent HOME
adb shell locksettings set-pin 1234 >/dev/null; seed plan "$(node scripts/seed.mjs plan 150 99999)"; sleep 3; adb reboot; sleep 20; booted 60; say "restarted after ${SECONDS}s"
for _ in $(seq 1 40); do ringing && break; sleep 5; done; sleep 3; shot 09-after-restart; ok "alarm rings before the phone is unlocked" ringing
adb logcat -d >> out/logcat1.txt; mv out/logcat1.txt out/logcat.txt; grep -E "E AndroidRuntime|ERROR:CONSOLE|INFO:CONSOLE|Uncaught" out/logcat.txt | head -80 > out/errors.txt; rm out/logcat.txt
ok "no crash" '! grep -q "Process: app.dayline" out/errors.txt'
if curl -sfIL https://github.com/JagbirSingh123/dayline/releases/latest/download/manifest.json >/dev/null; then ok "an update signed with another key is refused" '! LIMIT=20 adb shell ls /data/data/app.dayline/files/www 2>/dev/null | grep -q .'; fi
exit $fail
