# Screen effects

Every screen effect lives here once. A build step turns it into the code for the Android and Mac apps, and the
Effect Studio previews it in a browser. You edit effects in the Studio (or by hand in these files) and never edit the
generated files.

```
effects/
  index.json               the effects, in the order the apps list them
  lib/common.glsl          helpers every effect can use (hash, fbm, edge, ...). Pure: reads no uniforms.
  lib/platform.glsl        paint(), liveOut(), scr(), blurScr(): the helpers that read uniforms (Android, web)
  lib/platform.metal       the same four for Metal (Mac). Keep the two in step.
  fx/<id>/effect.json      name, category (which filter lists it on Android), textures, glow colour, parameters
  fx/<id>/effect.glsl      the shader: one function  vec4 <id>() { ... }
```

## Edit in the Studio

```bash
node tools/effects/serve.mjs
```

Open http://localhost:5177. Pick an effect, change the code or the sliders, and watch it play. **Save** writes into
`effects/`. **Save and build apps** also regenerates the app code. The server listens on this computer only.

## Generate the app code

```bash
node tools/effects/build.mjs           # write the generated files
node tools/effects/build.mjs --check   # fail if they are out of date
```

It writes three files. Do not edit them:

| File | Used by |
| --- | --- |
| `android/app/src/main/assets/effects.glsl` | Android (all effects in one shader file) |
| `android/app/src/main/java/com/farih/chargealarm/ScreenEffects.kt` | Android effect list |
| `macos/Sources/GeneratedEffects.swift` | Mac effect list and the Metal source (translated from the GLSL) |

It also writes `assets/engine_head.glsl` and `engine_main.glsl`, the shared code the Android app puts around a
downloaded effect.

Then build and release the apps as usual. An effect with `"bundled": true` ships with the next release.

## Publish an effect online

The Android app downloads published effects without a new release. (The Mac app does not yet.)

1. Once: `node tools/effects/publish.mjs keygen` creates the signing key in `~/.config/chargealarm/`.
   **Back it up.** The app holds the matching public key, so a lost key means a new app release with a new one.
2. In the Studio, press **Publish** (or `node tools/effects/publish.mjs publish <id>`). It checks the effect,
   renders its picture and writes the signed list into `catalog/site/`. A changed effect gets a higher `version`.
3. Try it on a real phone, then press **Deploy online** (Vercel CLI; it asks you to sign in once).
4. Commit `catalog/site/`: it is the record of what is published.

The project is at https://battery-alarm-studio-effects.vercel.app. Linking a fresh clone can connect the Vercel
project to the GitHub repository; keep it disconnected, or a push would deploy the repository over the catalog.

**Unpublish** takes an effect off the list; phones that already use it keep it. If you change
`lib/common.glsl`, `lib/platform.glsl` or the uniforms in a way published effects depend on, raise `ENGINE` in
`tools/effects/assemble.mjs` and in `Catalog.kt`.

A debug build can use a catalog on your machine: serve `catalog/site` with `python3 -m http.server 8000`
and build with `-PcatalogUrl=http://10.0.2.2:8000` (the emulator's address for your computer).

## Writing an effect

An effect is one function, `vec4 <id>() { ... }`, in GLSL ES 3.00. It returns premultiplied colour. Use `paint(colour, alpha)`
when drawing over other apps and `liveOut(colour, cover)` when bending the picture behind it (`uLive > 0.5`).

Inputs: `vUv` (0..1, top-left origin), `uSize` (pixels), `uTime` (seconds), `uStrength` (0.6..1, grows while ignored),
`uFade`, `uKind` (0 charged alert, 1 low battery), `uPercent`, `uCursor`, textures `uTex0`/`uTex1` and the screen `uScreen`
(use `scr(uv)` and `blurScr(uv, r)`).

Rules that keep the Mac translation working:

- Helper functions inside an effect file may not read `uTime`, `uSize`, `vUv` or any other uniform. Pass the value in.
- Use only the common subset: `vec2/3/4`, `float`, `int`, `mix`, `smoothstep`, `fract`, `floor`, `atan(y, x)`, `mod(x, y)`,
  `for` loops with a fixed count, `const` tables at the top of the file.
- Name effect-local helpers so they do not clash with another effect's (all effects share one file).

### Parameters

Every effect has two built-in sliders: **Speed** scales `uTime` and **Intensity** fades the finished effect (what `paint()` and `liveOut()` return). Add your own in
`effect.json`:

```json
"params": [{ "name": "orbs", "label": "Orb count", "min": 0, "max": 2, "default": 1, "step": 0.01 }]
```

Use it in the shader as `p_orbs`. The Studio makes it a live slider. The apps get the **default** value baked in as a constant.

### Native effects

An effect with `"native": true` (Robot visitor) is drawn in Swift and has no shader. It only shows in the Mac list.

## Checks

```bash
node tools/effects/check.mjs
```

It checks that generated files are current, that the Metal source compiles, that every effect renders in WebGL2 (headless
Chrome), and that the Metal and web pictures look alike. It writes a side-by-side `report.html`. It needs macOS and Chrome;
without them it skips what it can't run. The same check runs on every push (`.github/workflows/effects.yml`).

## Limits

- Phone GPUs are slower and less precise than a laptop. Test a heavy effect on the emulator or a phone.
- The Studio's "bends picture" mode uses a made-up screen, not a real one.
- The Metal translation is a small text rewriter, not a full compiler. If it can't handle something, the build says so;
  rewrite that line in the common subset.
