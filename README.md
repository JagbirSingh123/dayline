# Dayline

A personal day planner for Android: an alarm that follows the class timetable and the academic calendar, tasks, attendance, projects, Google Calendar, and a home screen widget.

**No personal data is in this repository.** The timetable, tasks and attendance are imported on the phone and stay there.

## Layout
- `web/` the screens and all the rules. `core.js` is pure logic, `import.js` reads the timetable CSV and the calendar PDF, `app.js` draws.
- `android/` the phone side: alarm, notifications, widget, calendar access, updater. It uses no libraries besides Android itself.
- `test/` logic tests. `scripts/emulator.sh` checks the alarm, widget and notifications on an emulator.

The web code works out a *plan* (alarms, notifications, widget contents for the next 10 days) and hands it to the phone side, which registers only the next moment with Android. Nothing runs in between.

## Releasing
Every push to `main` is tested and then released. A change under `web/` reaches the phone by itself. For a change under `android/`, raise `shell` in `android/app/build.gradle.kts`: the app then offers an update.

`[quick]` in the commit message skips the emulator.

## Security
- The web view cannot reach the network: every request is answered from the app's own files, and the address it uses does not exist.
- Only `Updater.kt` goes online, and only to this project's releases. The release list must be signed with the key that signed the installed app. Files are checked against the list, and older versions are refused.
- The signing key is not in the repository. It is the Actions secret `SIGNING_KEY` (base64 of the PKCS#8 key for `signing/cert.pem`).
- Text from the calendar or from files is always shown as text, never as HTML.
- Class group messages (off by default): `Messages.kt` looks only at WhatsApp notifications and keeps only groups the person chose; private chats and other apps are dropped at once, and of other groups only the name is kept, for the list to choose from. `notices.js` turns dates into tasks on the phone. Only people the person marked can add tasks directly, and a cancelled class always needs an OK.
- No analytics, no accounts, no cloud backup by Android.
