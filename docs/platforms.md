# Plan for other platforms

Status: macOS is released. Android alerts and screen effects are built and checked on an emulator, not yet on a phone.

## Repository layout

```
macos/    Swift app (Sources, Info.plist, build.sh, make-icon.swift)
android/  Kotlin app (stage 1)
windows/  C# app (not started)
shared/   Assets every platform uses (textures and their credits)
docs/     Screenshots and this plan
```

Each platform keeps its own code and build. Only assets, rune data and the
behaviour described below are shared. No cross-platform framework: overlays,
battery reading and background running are native work on every platform.

## Behaviour to keep the same

- Charged alert: charger connected and battery at or above the level (default 80%).
- Low battery alert: on battery and at or below the level (default 20%).
- Per alert: on/off, level, text with `{percent}` and `{level}`, sound, repeat.
- Snooze, "stop until the charger changes", pause all.
- Settings sections are shared by both alerts unless switched to "Separate".

## Android (in progress)

Kotlin and Jetpack Compose, Android 8 or later. Test on the emulator, then a phone.

1. **Alerts:** foreground service watching the battery (needs a permanent
   notification), full-screen alarm with Snooze and Stop, sound, settings.
2. **Effects:** overlay with the "Display over other apps" permission, shaders
   rewritten in GLSL ES. Start with Frozen and Dark magic. An overlay that passes
   touches through can be at most 80% opaque (Android 12 and later).
3. **Release:** signed APK on GitHub Releases. Google Play only if wanted later.

Left out: bending the real screen (needs capture consent every time), and maximum
battery capacity (not generally available to normal apps). Cycle count needs
Android 14 or later.

Risks: some phone brands stop background services; the emulator cannot show that.

Done when: both alerts fire on a real phone with the app closed and the screen off.

## Windows (waits for a Windows laptop)

C# and .NET, tray icon app, shaders rewritten in HLSL.

1. **Alerts:** tray icon, battery status, popup, sound, notification, settings.
2. **Effects:** transparent click-through window on top; screen bending through
   Windows screen capture.
3. **History:** maximum capacity, and cycle count where the laptop reports it.
4. **Release:** unsigned installer or zip; SmartScreen will warn.

Not started until the effects and battery readings can be tried on real hardware.

## Releases

macOS keeps its `vX.Y.Z` tags. Other platforms use `android-vX.Y.Z` and
`windows-vX.Y.Z`, so the "latest release" download link in the README must then
point at specific tags. The workflows for each are in [releases.md](releases.md).
