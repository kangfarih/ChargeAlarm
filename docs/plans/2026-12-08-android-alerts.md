# Android stage 1 (alerts) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android app that rings when the battery is charged or low, even with the app closed and the screen off.

**Architecture:** A foreground service listens for battery changes and passes them to a pure `AlertEngine`, which decides whether to ring or stop. An `Alarm` class does the sound and notification; a Compose activity shows the full-screen alarm, another shows settings.

**Tech Stack:** Kotlin 2.2.10 (built into the Android Gradle Plugin), AGP 9.1.1, Gradle 9.3.1, Jetpack Compose (BOM 2025.12.00), activity-compose 1.10.1, core-ktx 1.18.0, SharedPreferences with `org.json`.

**Spec:** `docs/platforms.md`

## Global Constraints

- Folder `android/`; application id and package `com.farih.chargealarm`.
- `minSdk 26`, `compileSdk 36`, `targetSdk 36`. JDK: Android Studio's bundled Java 21.
- No dependencies beyond those listed. No network permission.
- No test files (owner's rule). Each task is checked by building and by driving the emulator.
- Do not commit or push without the owner's yes.
- Defaults: charged 80% (range 50–100), low 20% (range 5–50), step 5.
- Charged text: "Unplug your charger" / "Battery is at {percent}% (alert set at {level}%)."
- Low text: "Plug in your charger" / "Battery is low: {percent}% (alert set at {level}%)."
- Ring for 1 (one time), 10, 30 or 60 s (default 60). Repeat 0, 1, 2, 5, 10 or 15 min (default 5). Volume 0.1–1.0 (default 1.0). Snooze 5, 10, 15, 30 or 60 min (default 15).

Commands used below (from the repository root):

```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
```
```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
```
```bash
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
```

Emulator: `emulator -avd vsx_pixel` (Android 14). Fake the battery with
`adb shell dumpsys battery set level 80`, `adb shell dumpsys battery set ac 1`,
`adb shell dumpsys battery unplug`, and `adb shell dumpsys battery reset` when done.

## Differences from the Mac app

- While the phone is unlocked and in use, Android shows the alarm as a banner with Snooze and Stop, not full screen. The full-screen alarm appears when the screen is off or locked.
- There is no "Show notification" switch: the notification carries Snooze and Stop, so every alarm posts one. The switches are "Full-screen alarm" and "Play alarm sound".
- Popup size and position do not apply; colour does.
- Sounds are the phone's alarm sounds or your own file. Siren and Geiger come with the effects stage.

## Review Focus

1. Phone restarts: monitoring resumes without opening the app (Task 2).
2. After "Stop", the system kills and restarts the service: the same alarm stays stopped (Task 3 stores it, Task 4 checks it).
3. Screen off and battery level unchanged: snooze and repeat still ring on time (Task 4).
4. Notification or full-screen permission refused: the settings screen says what will not work (Task 5).
5. Custom sound file deleted: the default alarm sound plays instead of silence (Task 4).

---

### Task 1: Project that builds and installs

**Files:**
- Create: `android/settings.gradle.kts`, `android/build.gradle.kts`, `android/app/build.gradle.kts`, `android/gradle.properties`, Gradle wrapper (9.3.1)
- Create: `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/com/farih/chargealarm/MainActivity.kt`, `res/values/strings.xml`, adaptive launcher icon (battery shape, vector)
- Modify: `.gitignore` (add `.gradle/`, `local.properties`, `*.apk`; `build/` is already there)

**Interfaces:**
- Produces: `MainActivity : ComponentActivity`; app name "ChargeAlarm".

- [ ] **Step 1:** Create the project with the versions above, plugins `com.android.application` and `org.jetbrains.kotlin.plugin.compose` (2.2.10). Generate the wrapper with `gradle wrapper --gradle-version 9.3.1` inside `android/`.
- [ ] **Step 2:** `MainActivity` shows the text "ChargeAlarm".
- [ ] **Step 3:** Run `./android/gradlew -p android assembleDebug`. Expected: `BUILD SUCCESSFUL`.
- [ ] **Step 4:** With the emulator running, `./android/gradlew -p android installDebug`, then `adb shell am start -n com.farih.chargealarm/.MainActivity`. Expected: the app opens.

### Task 2: Watching the battery in the background

**Files:**
- Create: `Battery.kt`, `MonitorService.kt`, `BootReceiver.kt`
- Modify: `AndroidManifest.xml`, `MainActivity.kt`

**Interfaces:**
- Produces: `data class BatteryState(val percent: Int, val pluggedIn: Boolean)`; `fun batteryState(intent: Intent): BatteryState?`; `MonitorService.start(context: Context)`.

- [ ] **Step 1:** `batteryState`: percent is `level * 100 / scale`; plugged in when `EXTRA_PLUGGED != 0`; null when level or scale is missing.
- [ ] **Step 2:** `MonitorService`: foreground service, type `specialUse` (subtype "battery level alarm"), `START_STICKY`. Registers `ACTION_BATTERY_CHANGED` in code. Permanent notification on channel `monitor` (`IMPORTANCE_MIN`) reading "Watching battery: 80%, charging" or "…, on battery".
- [ ] **Step 3:** Permissions: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`, `POST_NOTIFICATIONS` (asked on first launch, Android 13+), `RECEIVE_BOOT_COMPLETED`. `BootReceiver` also handles `MY_PACKAGE_REPLACED`. `MainActivity` starts the service on launch.
- [ ] **Step 4:** Install, open once, then set level 55 and plug in with the commands above. Expected: notification reads "Watching battery: 55%, charging".
- [ ] **Step 5:** `adb reboot`, do not open the app. Expected: the notification returns.

### Task 3: Alert rules and saved settings

**Files:**
- Create: `Model.kt`, `Store.kt`, `AlertEngine.kt`

**Interfaces:**
- Consumes: `BatteryState`.
- Produces:

```kotlin
enum class AlertKind { FULL, LOW }
enum class Section { WHEN, TEXT, LOOK, SOUND }
data class AlertConfig(
    val enabled: Boolean, val level: Int,
    val fullScreen: Boolean, val playSound: Boolean, val repeatMinutes: Int,
    val title: String, val message: String, val color: Long,
    val soundUri: String?, val volume: Float, val ringSeconds: Int,
) { fun filled(text: String, percent: Int): String
    fun copy(section: Section, from: AlertConfig): AlertConfig }
data class AppSettings(val full: AlertConfig, val low: AlertConfig, val separate: Set<Section>,
                    val snoozeMinutes: Int, val paused: Boolean) { operator fun get(kind: AlertKind): AlertConfig }
data class Active(val kind: AlertKind, val isTest: Boolean)
data class Runtime(val snoozedUntil: Map<AlertKind, Long>, val stopped: Set<AlertKind>, val active: Active?)
class Store(context: Context) { var settings: AppSettings; var runtime: Runtime }
sealed interface Decision { data object None : Decision; data object Dismiss : Decision
    data class Fire(val kind: AlertKind, val percent: Int) : Decision }
object AlertEngine {
    fun decide(battery: BatteryState, settings: AppSettings, runtime: Runtime, now: Long): Pair<Decision, Runtime>
    fun snooze(runtime: Runtime, minutes: Int, now: Long): Runtime
    fun stop(runtime: Runtime): Runtime
}
```

- [ ] **Step 1:** `Store` saves both values as JSON in SharedPreferences. Fresh defaults: `separate = {TEXT}`, colour green for charged and red for low, `soundUri = null` (the phone's default alarm).
- [ ] **Step 2:** `decide`, in this order (same as `check()` in `macos/Sources/AppDelegate.swift`):
  - Charger removed clears snooze and stop for FULL; charger connected clears them for LOW.
  - A non-test active alarm is dismissed when paused, disabled, or its condition no longer holds.
  - Nothing new fires while an alarm is active or while paused.
  - FULL matches when plugged in and `percent >= level`; LOW when unplugged and `percent <= level`. Skip if disabled, stopped, snoozed past `now`, or both outputs are off. FULL is checked first.
- [ ] **Step 3:** `snooze` and `stop` clear `active`; for a test alarm they change nothing else.
- [ ] **Step 4:** Build. Expected: `BUILD SUCCESSFUL`.

### Task 4: Ringing, Snooze and Stop

**Files:**
- Create: `Alarm.kt`, `AlarmActivity.kt`, `ActionReceiver.kt`
- Modify: `MonitorService.kt`, `AndroidManifest.xml`

**Interfaces:**
- Consumes: `AlertEngine`, `Store`.
- Produces: `class Alarm(context) { fun start(kind: AlertKind, percent: Int, config: AlertConfig); fun stop() }`; service intent actions `CHECK`, `SNOOZE`, `STOP`, `TEST` (extra `kind`).

- [ ] **Step 1:** On each battery change and `CHECK`, the service runs `decide`, saves the runtime, and starts or stops `Alarm`. `TEST` fires a test alarm showing the alert level as the percentage.
- [ ] **Step 2:** `Alarm.start` posts on channel `alarm` (`IMPORTANCE_HIGH`, channel sound off) with Snooze and Stop actions, plus a full-screen intent to `AlarmActivity` when `fullScreen` is on. Sound uses `MediaPlayer` with `USAGE_ALARM`, looping until `ringSeconds` pass (1 means play once). If `soundUri` cannot be opened, use the default alarm sound. Hold a partial wake lock for the ring time only.
- [ ] **Step 3:** `AlarmActivity`: shows over the lock screen and turns the screen on; background in the alert colour; title, message, "Snooze N min" and "Stop until unplugged" (charged) or "Stop until plugged in" (low). Closes when the alarm is dismissed.
- [ ] **Step 4:** Snooze end and repeat use `AlarmManager.setExactAndAllowWhileIdle` to send `CHECK`. Permissions: `USE_EXACT_ALARM`, `SCHEDULE_EXACT_ALARM` (maxSdk 32), `USE_FULL_SCREEN_INTENT`, `WAKE_LOCK`.
- [ ] **Step 5:** Install. Screen off (`adb shell input keyevent 223`), set level 80 and plug in. Expected: screen wakes, full-screen alarm, sound.
- [ ] **Step 6:** Snooze for 5 min, screen off, change nothing. Expected: rings again after 5 minutes.
- [ ] **Step 7:** Press Stop, then kill the process with `adb shell 'run-as com.farih.chargealarm kill -9 $(pidof com.farih.chargealarm)'` and wait for the service to return. Expected: silent. Unplug and plug in. Expected: rings.
- [ ] **Step 8:** Unplug, set level 20. Expected: low alarm. Plug in. Expected: it stops by itself.

### Task 5: Settings screen

**Files:**
- Create: `SettingsScreen.kt`, `SoundPicker.kt`
- Modify: `MainActivity.kt`

**Interfaces:**
- Consumes: `Store`, `AlertConfig.copy(section, from)`, service action `TEST`.

- [ ] **Step 1:** Top card: current battery, "Pause all alerts", and both alerts with on/off and level.
- [ ] **Step 2:** One card per `Section` ("When it alerts", "Text", "Look", "Sound"), each with a "Separate" switch. Shared: edits write to both alerts. Separate: a Charged / Low battery selector appears; turning Separate off copies the shown alert to the other. Same rules as `AlertsView` in `macos/Sources/SettingsView.swift`.
- [ ] **Step 3:** Sound card: pick from `RingtoneManager.TYPE_ALARM` or a file (`OpenDocument`, `audio/*`, persisted read permission), play/stop button that repeats for the ring time, volume, ring time. Bottom: snooze length, "Test charged", "Test low".
- [ ] **Step 4:** Warning rows with a button to the matching system settings when notifications are off, when `canUseFullScreenIntent()` is false (Android 14+), or when battery optimisation is on ("Some phones stop background apps").
- [ ] **Step 5:** On the emulator: change the charged level to 60, turn Sound "Separate" on, pick two sounds, restart the app. Expected: all values kept. Revoke notifications (`adb shell pm revoke com.farih.chargealarm android.permission.POST_NOTIFICATIONS`). Expected: warning row shown.

### Task 6: Check on a real phone

**Files:**
- Modify: `README.md` (Android section: build command, permissions, differences above), `docs/platforms.md` (status)

- [ ] **Step 1:** Owner enables USB debugging and connects the phone; `adb devices` lists it; run `installDebug`.
- [ ] **Step 2:** Close the app, turn the screen off, charge past the set level (set it just above the current charge to save time). Expected: the alarm rings.
- [ ] **Step 3:** Leave it unplugged overnight with the low level just under the current charge. Expected: the low alarm rings. If it does not, record the phone model and its battery settings.
- [ ] **Step 4:** Update the two documents with what was observed.
