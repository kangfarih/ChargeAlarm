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
  fx/<id>/effect.json      name, category (which filter lists it on Android), textures, glow colour
  fx/<id>/effect.glsl      the shader: its controls at the top, then Shadertoy's  void mainImage(...) { ... }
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
Publishing happens in the [online Studio](https://battery-alarm-effects-studio.vercel.app/studio): people sign in and
submit, the admin approves. Its database is the only record of what is published; see [web/README.md](../web/README.md).

## Default effects

The admin picks the default effects in the Studio, under Admin > Library > Defaults. The Android app downloads the ones
a phone does not have, and newer versions of them, the next time it is opened online, and shows them in that order under
All. Other effects wait for a press on Download or Update. The effects built into the app are the safety copy for a
phone without a connection, so bring them up to date before a release, as below.

## The database is the main copy

The Studio's database holds every effect: what is published online, and the effects built into the apps (table
`builtins`, filled once from this folder by `web/import.mjs`). The site reads the built-in effects from there, and
`effects/fx/` is the backup that the apps are built from.

To change a built-in effect, open it in the Studio as the admin and publish it. Phones get it by themselves when it is
a default effect, and with a press on Update otherwise. Before the next app release, bring it into the repo:

    node tools/effects/pull.mjs            # copies newer effects, rebuilds the app code
    git diff                               # look over what came in, then commit it

`pull.mjs` copies every effect published online that is newer than the one here, built-in effects included (their
Android and Swift names stay, so alerts saved with them keep working, and their picture comes too). It checks each
one against the signed list. A built-in effect whose folder is missing here is put back from the database. The
Android release workflow runs `node tools/effects/pull.mjs --check` and warns when the repo is behind, without
stopping the release. Effects drawn by the apps' own code (`"native": true`) live only here.

If you change `lib/common.glsl`, `lib/platform.glsl` or the uniforms in a way published effects depend on, raise `ENGINE` in
`assemble.mjs` and `Effects.kt`; older apps then skip the effects made for the new engine. Effects published before
the change have to be published again.

## Writing an effect

The full guide, with every input, control and limit and a worked example, is [docs/shader-format.md](../docs/shader-format.md).

An effect is written the way Shadertoy writes one, `void mainImage(out vec4 fragColor, in vec2 fragCoord)`, in
GLSL ES 3.00, so code copies straight between the Studio and Shadertoy-style previewers. `fragCoord` counts pixels
from the bottom left, and `fragColor` is plain colour whose alpha is how much of the phone it covers. The build turns
`mainImage` into the function the engine calls, `vec4 <id>()`, in place, so the apps' shared files and the Mac
translation work as before (`fromShadertoy` in `assemble.mjs`). Shadertoy's `iResolution`, `iTime`, `iFrame`,
`iMouse` and `iChannel0`/`1` work; the alarm adds `uKind`, `uPercent`, `uStrength`, `uLive` and `scr()`. The full
list is in the guide.

Effects written in the older form, `vec4 <id>() { ... }` returning `paint()` or `liveOut()`, still work.
`node tools/effects/to-mainimage.mjs` rewrites them into `mainImage` with the same picture, and the Studio does the
same when one is opened.

Rules that keep the Mac translation working:

- Helper functions inside an effect file may not read `iTime`, `iResolution`, `uKind` or any other input. Pass the value in.
- Use only the common subset: `vec2/3/4`, `float`, `int`, `mix`, `smoothstep`, `fract`, `floor`, `atan(y, x)`, `mod(x, y)`,
  `for` loops with a fixed count, `const` tables at the top of the file.
- Name effect-local helpers so they do not clash with another effect's (all effects share one file).

### Controls

Every effect has two built-in sliders: **Speed** scales `uTime` and **Intensity** fades the finished effect (what `paint()` and
`liveOut()` return). Declare your own at the top of `effect.glsl`, one per line:

```glsl
uniform float p_size;   // @label("Size") @range(0.6, 1.4) @default(1.0) @step(0.01)
uniform vec2  p_offset; // @label("Position") @range(-0.5, 0.5) @default(-0.12, 0.15)
uniform vec3  p_tint;   // @color @default(1.0, 0.55, 0.2)
uniform int   p_shape;  // @options("Flat", "Diagonal") @default(1)
uniform bool  p_stars;  // @default(true)
// @detail("Low", "Medium", "High") @default(2)
```

| Type | Control | Settings |
| --- | --- | --- |
| `float` | slider | `@range(lowest, highest)` needed, `@default`, `@step` (0.01 if left out) |
| `vec2` | two sliders, across and down | `@range` for both, `@default(x, y)` |
| `vec3` with `@color` | colour | `@default(r, g, b)`, each 0.0 to 1.0 |
| `int` with `@options` | choice | `@options("A", "B", ...)` (2 to 8), `@default` is the number of the option, from 0 |
| `bool` | on or off | `@default(true)` or `false` |

Every control takes `@label("...")` (the name when left out). Use them in the shader as `p_size` and so on. The
Studio shows them as live controls. The Android app shows them too, on the effect's page, starting at the
`@default` values, and saves what someone picks with each alert. The Mac app gets the `@default` value baked in as a
constant.

`@detail` names 2 to 4 detail levels, lowest first. The shader sees the level as `DETAIL` (0 is the lowest), for
example `#if DETAIL >= 2`. On Android someone can pick a level, or leave it on Auto: that starts at the `@default`
level and goes one lighter each time the phone takes longer than 40 ms a frame for about two seconds. The Mac app
uses the `@default` level.

### How phones get the controls

Publishing stores two versions of each effect's code. Version 1 (`fx/`, `ENGINE`) has every control fixed at its
default, for apps from before controls. Version 2 (`fx2/`, `LIVE_ENGINE`) declares the effect's own controls as
uniforms, and its catalog entry lists them under `params` and `detail`, which the app reads. Both go in the one
signed list. The effects built into the Android app use version 2 too. Effects published before version 2 existed
reach phones as version 1 until they are published again.

Effects made before controls were declared in the code keep their sliders in `effect.json` as `params`; they still
work. `node tools/effects/migrate-params.mjs` moves them into `effect.glsl` and checks that the apps' shader stays
exactly the same. `node --test tools/effects/params.test.mjs` tests how controls are read.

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
- The Studio's "bends picture" mode uses a made-up screen, unless you give it a background picture.
- Online, an effect has to compile before it can be submitted or published: the server compiles it with glslang,
  at every detail level (`web/lib/compile.mjs`). A submitted effect may only use `for` loops with a fixed number
  of rounds, at most 64 each and 256 for loops inside loops (`heavyCode` in `tools/effects/rules.mjs`). The admin's
  own effects are not held to the loop limits.
- The Metal translation is a small text rewriter, not a full compiler. If it can't handle something, the build says so;
  rewrite that line in the common subset.
