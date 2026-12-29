<p align="center"><img src="docs/icon.png" width="128" alt="ChargeAlarm icon"></p>

<h1 align="center">ChargeAlarm</h1>

<p align="center">A small, free macOS app that reminds you to unplug your charger, or to plug it in.</p>

<p align="center">
  <img src="docs/popup-charged.jpg" width="360" alt="Popup: Unplug your charger">
  <img src="docs/popup-low.jpg" width="360" alt="Popup: Plug in your charger">
</p>

## Features

- **Charged alert** when the charger is connected and the battery reaches your level (default 80%)
- **Low battery alert** when you are on battery and drop to your level (default 20%)
- Popup window, alarm sound and notification, each switched on or off per alert
- Full-screen effects (beta): Danger siren, Radiation, Frozen, Damaged, Old machine, Power overload, Water filling, Lights out, Glitch, Dark magic, Chaos magic, Sorcerer magic and Robot visitor. Drawn with Metal shaders; clicks pass through. Optionally bends the real screen (needs Screen Recording permission)
- Both alerts on one tab: each settings section is shared, or switched to "Separate" to set it per alert
- Custom title and message, with `{percent}` and `{level}` placeholders
- Popup size (standard, large, full screen), position and color
- Mac system sounds, built-in Siren and Geiger counter sounds, or your own audio file, with a play button, volume, ring time and repeat interval
- Snooze, "stop until the charger changes", and pause all
- Optional: put the Mac to sleep at a low battery level, after a 30 second countdown you can cancel (off by default)
- Battery history: maximum capacity and cycle count recorded once a day, with charts. Data stays on your Mac
- Menu bar menu shows the latest battery health, cycle count and condition, and the app's version
- Menu bar icon, with an option to show the battery percentage inside it
- Optional Dock icon and Start at Login
- Native Swift, with no third-party dependencies. The only network request is a daily check of this repository's latest release on GitHub, which downloads and installs a newer signed version. With automatic updates turned off in the menu, it only tells you, and downloads when you choose to

> ChargeAlarm only **reminds** you. It does not stop or limit charging.

## Screenshots

| Alerts | General |
|---|---|
| ![Alert settings](docs/settings-alerts.jpg) | ![General settings](docs/settings-general.jpg) |

Full-screen effects, as rendered over a test desktop:

![Full-screen effects](docs/effects.jpg)

## Requirements

- A Mac laptop with macOS 13 or later (builds for Apple silicon and Intel; so far tried only on an Apple M4 with macOS 15.7.4)
- Xcode, only if you build from source

## Install

### Download

1. Download **ChargeAlarm.dmg** from the [latest release](https://github.com/kangfarih/ChargeAlarm/releases/latest).
2. Open it and drag **ChargeAlarm** into **Applications**.
3. Open ChargeAlarm.

> **Security warning:** the app is ad-hoc signed and **not notarized by Apple**, so macOS will likely block it the first time. If you trust it, try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**.

### Build from source

Requires Xcode.

```bash
git clone https://github.com/kangfarih/ChargeAlarm.git
cd ChargeAlarm
./macos/build.sh
open macos/dist/ChargeAlarm.dmg
```

## Usage

1. Choose a level on the **Charged alert** and **Low battery alert** tabs.
2. Click **Test this alarm** to preview it.
3. Turn on **Start at Login** under **General**.

Closing the window keeps the app running. To show it again, click the Dock icon or open the app again. This also works when a crowded menu bar or the camera notch hides the menu bar icon.

| Popup button | What it does |
|---|---|
| Snooze | Hides the alert for the snooze time (default 15 minutes) |
| Stop until unplugged / plugged in | Silences that alert until the charger changes |

If the popup is off, snooze or stop an active alarm from the window or the menu bar icon.

## Limitations

- No alerts while the Mac is asleep.
- No alarm sound can be heard while the Mac is muted.
- "Pause all alerts" resets when the app restarts.

## Uninstall

Turn off **Start at Login**, quit ChargeAlarm, then move it from **Applications** to the **Trash**. To also remove its settings:

```bash
defaults delete local.chargealarm
```

Battery history is stored in `~/Library/Application Support/local.chargealarm/history.json`. Move that folder to the Trash to remove it.

## Editing screen effects

Effects are written once in `effects/` and generated for Android and Mac. The Android app can also download effects published in the online Studio, [Battery Alarm Effects Studio](https://battery-alarm-effects-studio.vercel.app) (its code is in [web/](web/README.md)), without a new release. To add or change one:

```bash
node tools/effects/serve.mjs
```

Open http://localhost:5177 for a live preview with sliders, edit, then **Save and build apps**. Rules and the file format are in [effects/README.md](effects/README.md). The pictures on the Android Effects tab come from `node tools/effects/thumbs.mjs` (macOS): run it after adding or changing an effect, then commit `android/app/src/main/assets/thumbs/`. `node tools/effects/check.mjs` checks that the generated files are current and that the Metal and web versions look the same.

## Project layout

| File | Contents |
|---|---|
| `macos/Sources/main.swift` | Entry point |
| `macos/Sources/AppDelegate.swift` | Alert logic, menu bar, window, Start at Login |
| `macos/Sources/History.swift` | Daily battery health readings and charts |
| `macos/Sources/Battery.swift` | Battery reading (IOKit) |
| `macos/Sources/Settings.swift` | Settings and defaults |
| `macos/Sources/SettingsView.swift` | Settings window (SwiftUI) |
| `macos/Sources/Alarm.swift` | Sound and popup |
| `macos/Sources/ShaderEffects.swift` | Draws the Metal effects, and the live screen feed |
| `macos/Sources/GeneratedEffects.swift` | Effect list and Metal source. Generated from `effects/`: do not edit |
| `macos/Sources/Effects.swift` | Overlay windows, Robot visitor and a fallback glow |
| `macos/Sources/Synth.swift` | Generated Siren and Geiger counter sounds |
| `macos/Sources/StatusIcon.swift` | Menu bar icon with percentage |
| `macos/make-icon.swift` | Draws the app icon |
| `macos/build.sh` | Builds the universal app and DMG |
| `effects/` | The screen effects, written once: one shader and one small JSON file each. See [effects/README.md](effects/README.md) |
| `tools/effects/` | Generates the Android and Mac effect code from `effects/`, and checks it |
| `tools/effect-studio/` | Browser editor to preview and edit effects (`node tools/effects/serve.mjs`) |
| `shared/textures/` | Effect textures and their credits, usable by every platform |
| `docs/` | Screenshots and the plan for other platforms |

To check what the app reads from your battery:

```bash
macos/dist/ChargeAlarm.app/Contents/MacOS/ChargeAlarm --status
```

## Android

[Get it on Google Play](https://play.google.com/store/apps/details?id=com.farih.chargealarm). New versions reach the store after Google's review, so it can be behind this repository.

<p>
  <img src="docs/android-main.jpg" width="240" alt="Android Home tab: battery gauge and facts, with a card to drag both alert levels and change their effects">
  <img src="docs/android-effects.jpg" width="240" alt="Android Effects tab: a grid of screen effects">
  <img src="docs/android-charged.jpg" width="240" alt="Android full-screen alarm: Unplug your charger, water effect">
  <img src="docs/android-low.jpg" width="240" alt="Android full-screen alarm: Plug in your charger, danger effect">
</p>

Screenshots from an Android emulator with a simulated battery level.

The Android app is in `android/`, with four tabs: Home (battery facts, both alerts, and a card for what the phone still has to allow), Effects (browse, preview, and set speed and intensity), Alerts and Settings (with a test on a locked phone). It rings with the app closed, shows a full-screen alarm when the phone is locked or off (a banner while you are using it), and keeps a small notification while it watches the battery. It has the Mac app's screen effects except Robot visitor: on the full-screen alarm, and, if you allow "Display over other apps", over whatever you are doing (dimmed underneath, touches pass through, with Snooze and Stop at the bottom, until you snooze or stop the alarm). No battery history yet. Checked on an emulator only.

Build with Android Studio, or from the repository root with its bundled Java:

```bash
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./android/gradlew -p android installDebug
```

A Windows version is not built yet. See the [plan for other platforms](docs/platforms.md).

## Contributing

Issues and pull requests are welcome.

## Credits

ChargeAlarm uses these works by other people. Full license texts are in [shared/textures/CREDITS.md](shared/textures/CREDITS.md) and in the app's About tab.

| What | By | License | Used for |
|---|---|---|---|
| [Eisblumen an glasscheibe](https://commons.wikimedia.org/wiki/File:Eisblumen_an_glasscheibe.JPG) | Lordnikon, Wikimedia Commons | Public domain | Frozen effect frost |
| [Ice001](https://ambientcg.com/view?id=Ice001) | ambientCG | CC0 | Frozen effect ice lighting |
| [Noise texture pack – cracks 3](https://opengameart.org/content/noise-texture-pack-cracks-3-512x512png) | OpenGameArt | CC0 | Damaged effect cracks |

## License

[MIT](LICENSE)
