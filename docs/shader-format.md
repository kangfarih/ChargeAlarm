# Writing a ChargeAlarm effect shader

How to write the code of an effect, so that it runs in the Studio, on Android and on the Mac, and so that every setting
shows up on the Studio's **Controls** tab and on the phone. It is for people and for AI agents.

Effects are written the way Shadertoy writes them, with `mainImage`, so code copies straight between the Studio and
Shadertoy or a Shadertoy-style previewer. The rules here are the ones the Studio checks.

## Quick start

1. In the [Studio](https://battery-alarm-effects-studio.vercel.app/studio), press **New effect** and pick one of the
   app's effects to start from. You get a copy of your own.
2. Open **Controls** and move something. The preview changes at once.
3. Open **Code** and change a number. When the code does not run, the reason shows with the line it is on.
4. Add a control of your own: put `uniform float p_size; // @label("Size") @range(0.5, 2.0) @default(1.0)` at the top,
   use `p_size` in the code, and it is on the Controls tab.
5. Press **Submit**. Once it is approved, it is on Discover and in the Android app.

Your work is saved as you go. The rest of this guide is for looking things up.

## The short version

```glsl
uniform float p_size;   // @label("Size") @range(0.5, 2.0) @default(1.0)
// ...more controls, one per line...

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;      // 0,0 is the bottom left, as in Shadertoy
    float a = smoothstep(0.5, 0.0, length(uv - 0.5) * p_size);
    fragColor = vec4(0.2, 0.6, 1.0, a);         // alpha: how much of the phone it covers
}
```

- The language is **GLSL ES 3.00** (WebGL2 / OpenGL ES 3.0). No `#version` line and no `main()`: the engine adds
  those around your code.
- The entry is Shadertoy's **`void mainImage(out vec4 fragColor, in vec2 fragCoord)`**. Its name never changes, so
  it does not have to match the effect's name, and the parameters may have other names (`out vec4 o, vec2 u`).
- `fragColor` is plain colour (not premultiplied) and its alpha is **how much of the phone the effect covers**.
- Settings are **controls**: `uniform <type> p_<name>; // @...` lines. Only those lines become controls.

## The entry function

Write one `mainImage` per effect, with any helpers and constants it needs above it. The engine calls it once for
every pixel:

- `fragCoord` is the pixel's position in pixels, from the **bottom left**, as in Shadertoy.
- `fragColor` starts as opaque black, `vec4(0.0, 0.0, 0.0, 1.0)`, so code that never sets alpha covers the whole
  screen, the way it shows in Shadertoy. `return;` ends early with the colour set so far.

The build turns `mainImage` into the function the apps call (`vec4 <id>()`), so it works the same on the web, on
Android (including phones with today's app) and on the Mac, for built-in effects and for effects published online.

### The older form

Effects used to be written as `vec4 <id>() { ... }`, named after the effect's id and returning
`paint(colour, alpha)` or `liveOut(colour, cover)`. That still works, but the Studio rewrites such code into
`mainImage` when it is opened (it looks the same), and new effects use `mainImage`. If a file has both, `vec4 <id>()`
is used.

## Coordinates

`fragCoord` and `fragCoord / iResolution.xy` start at the **bottom left**, as in Shadertoy, so pasted code is the
right way up. A few of the Studio's own inputs start at the **top left** instead: the picture behind (`scr()`,
`blurScr()`), the textures under their own names (`uTex0`, `uTex1`) and `vUv`. To use them, turn y round first:

```glsl
vec2 uv = fragCoord / iResolution.xy;           // bottom left
vec2 top = vec2(uv.x, 1.0 - uv.y);              // top left, for scr(top) and texture(uTex0, top)
```

Under Shadertoy's names the textures need no turning round: `texture(iChannel0, uv)` with `uv` from the bottom left
shows the picture the right way up, as in Shadertoy.

The screen is a phone held upright, so it is taller than wide. For round shapes, correct for that:

```glsl
vec2 p = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;   // circles stay round, 0,0 in the middle
```

## Inputs

Shadertoy's inputs work as they do there:

| Name | Type | What it is |
| --- | --- | --- |
| `iResolution` | `vec3` | Screen size in pixels (`.xy`) |
| `iTime` | `float` | Seconds since the alarm started, already scaled by the Speed control |
| `iFrame` | `int` | Frames since the start, counted at 60 a second |
| `iMouse` | `vec4` | A point in pixels from the bottom left. On phones it drifts slowly around the screen; in the Studio it stays in the middle |
| `iChannel0`, `iChannel1` | `sampler2D` | The effect's textures, picked under Screen and textures on the Controls tab (at most two) |

The Studio adds the alarm's own:

| Name | Type | What it is |
| --- | --- | --- |
| `uKind` | `float` | Which alert: `0.0` charged, `1.0` low battery. Compare with a margin: `uKind > 0.5` |
| `uPercent` | `float` | Battery level, 0 to 100 |
| `uStrength` | `float` | 0.6 to 1.0, grows while the alarm is ignored |
| `uLive` | `float` | Above 0.5 on the full-screen alarm, where you may change the picture behind |
| `uFade` | `float` | 0 to 1 while the alarm fades in. The engine applies it to `fragColor` already; read it only to time something to the fade |
| `scr(vec2 top)` | `vec3` | The colour of the picture behind, at a top-left position |
| `blurScr(vec2 top, float r)` | `vec3` | The same, blurred by `r` pixels |
| `DETAIL` | define | The detail level, when the effect declares `@detail` (below) |

Code that uses the alarm's inputs or the helpers below does not run in plain Shadertoy without them; see
[Copying to and from a previewer](#copying-to-and-from-a-previewer).

## Returning colour

Set `fragColor` to the colour and how much it covers:

```glsl
if (uLive > 0.5) {
    // The full-screen alarm: replace the picture behind with a changed copy of it.
    vec3 under = scr(vec2(uv.x, 1.0 - uv.y));
    fragColor = vec4(mix(under, col, sat(glow)), 1.0);
    return;
}
// Over other apps: see-through where alpha is 0.
fragColor = vec4(col, glow);
```

The engine fades the effect in, multiplies it by the **Intensity** control and blends it over the phone. Every
effect has **Speed** and **Intensity** without declaring them, so do not name a control `p_speed` or `p_intensity`.

## Shared helpers

These are part of every effect. Use them instead of writing your own copies:

| Helper | Returns |
| --- | --- |
| `sat(x)` | `x` clamped to 0..1 (`float` or `vec3`) |
| `sq(x)` | `x * x` |
| `hash(vec2 p)` | Random 0..1 for a point |
| `hash2(vec2 p)` | Two random values |
| `vnoise(vec2 p)` | Smooth value noise |
| `fbm(vec2 p)` | Layered noise, for clouds, smoke, water |
| `voronoi(vec2 p)` | Distance to the nearest cell point, and to the second nearest |
| `edge(vec2 uv)` | 0 in the middle of the screen, about 1 at the edges: for glows around the border |
| `segDist(vec2 p, vec2 a, vec2 b)` | Distance from `p` to the line from `a` to `b` |

These are the ones used most. Read [the full list](#for-people-working-in-the-repository) before writing a helper of your
own.

## Controls

Each line `uniform <type> p_<name>; // @...` at the top of the file becomes a control: on the Studio's Controls tab,
on the effect's page in the Android app (saved with each alert), and as a fixed constant in the Mac app. Use it in the
code by its full name, `p_size`.

```glsl
uniform float p_size;   // @label("Size") @range(0.6, 1.4) @default(1.0) @step(0.01)
uniform vec2  p_offset; // @label("Position") @range(-0.5, 0.5) @default(-0.12, 0.15)
uniform vec3  p_tint;   // @label("Colour") @color @default(1.0, 0.55, 0.2)
uniform int   p_shape;  // @label("Shape") @options("Flat", "Diagonal") @default(1)
uniform bool  p_stars;  // @label("Stars") @default(true)
// @detail("Low", "Medium", "High") @default(2)
```

| Type | Control | Needs | Optional |
| --- | --- | --- | --- |
| `float` | Slider | `@range(lowest, highest)` | `@default` (inside the range), `@step` (0.01 when left out), `@label` |
| `vec2` | Two sliders, across and down | `@range` for both values | `@default(x, y)`, `@step`, `@label` |
| `vec3` | Colour | `@color` (no values) | `@default(r, g, b)`, each 0.0 to 1.0, `@label` |
| `int` | Choice of buttons | `@options("A", "B", ...)`, 2 to 8 names | `@default`: the option's number, from 0. `@label` |
| `bool` | On or off | | `@default(true)` or `@default(false)`, `@label` |

Rules the checker enforces, so a control always shows up:

- **One declaration per line**, with the `@` settings in a `//` comment on the same line. `uniform float p_a, p_b;` is
  refused.
- The name after `p_` starts with a small letter and has only letters and digits: `p_glowSize`, not `p_glow_size`.
- **Only controls may be uniforms.** Any other `uniform` line is refused. The inputs above are already declared.
- Write numbers with a decimal point where GLSL needs a float (`@default(1.0)`), and text in double quotes.
- `@label` is what people see, up to 40 characters. Without it the control is labelled with its name.
- An online effect has **at most 8 controls**.
- Each setting appears once per line, and `@range` puts the lowest value first.

If a declaration breaks a rule, the Studio marks that line and the control does not appear until it is fixed.

### Detail levels

`// @detail("Low", "Medium", "High") @default(2)` names 2 to 4 levels, lowest first. The shader sees the chosen
level as `DETAIL` (0 is the lowest):

```glsl
for (int i = 0; i < 48; i++) {
    if (DETAIL < 2 && i >= 16) break;   // fewer rounds below High
    ...
}
```

Keep the number in the `for` line itself: the loop checker reads it from there. `#if DETAIL >= 2 ... #endif` works
too, for code that is not a loop header.

On Android the level can be picked, or left on Auto, which starts at `@default` and steps down on slow phones. The
Mac app uses the `@default` level. The server compiles the effect at every level, so each one must compile.

## Limits

- **Loops** must have a fixed number of rounds: `for (int i = 0; i < 24; i++)`. In an online effect a loop runs at
  most 64 rounds, and loops inside loops 256 rounds in all.
- **Size**: at most 50 KB of code for an online effect.
- **Helper names**: give helpers a prefix from the effect's name (`rain_drop`, not `drop`), because built-in effects
  share one file on Android and the Mac.
- **Helpers may not read inputs** (`iTime`, `iResolution`, `uKind`, the textures...) in effects built into the apps:
  pass the values in as arguments. Only `mainImage` reads them. The Mac translation needs this.
- Stick to the common subset for built-in effects: `float`, `int`, `vec2/3/4`, `mix`, `smoothstep`, `fract`, `floor`,
  `atan(y, x)`, `mod(x, y)`, `const` tables at the top of the file.
- Phones are slower and less precise than a computer. Keep heavy effects behind `@detail`, and check the frames a
  second, in the preview's settings.

## A complete example

An effect named "Pulse ring": a ring that pulses with the battery level, green for the charged alert and orange for
the low battery alert. It uses every kind of control.

```glsl
uniform float p_width;  // @label("Ring width") @range(0.01, 0.2) @default(0.06) @step(0.005)
uniform vec2  p_centre; // @label("Position") @range(0.2, 0.8) @default(0.5, 0.55)
uniform vec3  p_tint;   // @label("Colour") @color @default(0.3, 1.0, 0.5)
uniform int   p_style;  // @label("Style") @options("Ring", "Disc") @default(0)
uniform bool  p_sparks; // @label("Sparks") @default(true)
// @detail("Low", "High") @default(1)

// Helpers take everything as arguments and carry the effect's name.
float pulsering_sparks(vec2 p, float t) {
    float s = 0.0;
    for (int i = 0; i < 24; i++) {
        if (DETAIL < 1 && i >= 8) break;        // fewer sparks at the Low level
        float fi = float(i);
        vec2 at = vec2(hash(vec2(fi, 1.0)), fract(hash(vec2(fi, 2.0)) + t * 0.1));
        s += smoothstep(0.01, 0.0, length(p - at));
    }
    return s;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;                                   // bottom left
    vec2 p = (uv - p_centre) * vec2(iResolution.x / iResolution.y, 1.0);    // round on a tall screen
    float level = uPercent / 100.0;
    float radius = 0.1 + 0.25 * level + 0.02 * sin(iTime * 3.0);
    float d = length(p);
    float shape = p_style == 0 ? smoothstep(p_width, 0.0, abs(d - radius))
                               : smoothstep(radius, radius - p_width, d);
    vec3 col = uKind > 0.5 ? vec3(1.0, 0.5, 0.15) : p_tint;
    float a = shape * uStrength;
    if (p_sparks) a += pulsering_sparks(uv, iTime);
    if (uLive > 0.5) {
        fragColor = vec4(mix(scr(vec2(uv.x, 1.0 - uv.y)), col, sat(a)), 1.0);
        return;
    }
    fragColor = vec4(col, a);
}
```

This code passes the same checks the Studio runs.

## Copying to and from a previewer

`mainImage`, `fragCoord`, `iResolution`, `iTime`, `iFrame`, `iMouse` and `iChannel0`/`1` mean the same in the Studio
as in Shadertoy, so code that uses only them copies both ways unchanged.

- **From a previewer into the Studio:** paste it. Code that never sets alpha covers the whole screen, as it does there.
  To let the phone show through, set alpha to how much each pixel covers.
- **From the Studio into a previewer:** the previewer does not have the Studio's additions, so give it stand-ins at
  the top: the controls as constants (`#define p_size 1.0`, or `const float p_size = 1.0;` in place of the `uniform`
  line), the alarm's inputs (`const float uKind = 0.0;`, `uPercent`, `uStrength`, `uLive`) and any helpers the code
  calls, copied from [the full list](#for-people-working-in-the-repository).

## Checklist for an agent

Before you hand an effect over:

1. The entry is `void mainImage(out vec4 fragColor, in vec2 fragCoord)`, and it sets `fragColor` on every way out.
2. Every setting that should be adjustable is a `uniform ... p_<name>; // @...` line with the settings this guide
   lists, one per line, and nothing else is declared as a uniform.
3. Defaults sit inside their ranges, colours are 0 to 1, a choice's default is an option's number from 0.
4. Loops have fixed counts within the limits, helpers carry the effect's name and read no inputs.
5. `fragCoord` is from the bottom left; `scr()`, `uTex0`/`uTex1` and `vUv` get top-left positions.
6. Alpha is how much the effect covers: 1 where it hides the phone, 0 where the phone shows through.
7. It plays in the Studio with no errors under the code, and every control shows on the Controls tab.

## For people working in the repository

- The shared helpers, all of them, are in [effects/lib/common.glsl](../effects/lib/common.glsl), and the textures in
  [shared/textures](../shared/textures).
- The rules are checked by `tools/effects/params.mjs` (controls), `tools/effects/rules.mjs` (entry function, limits) and
  `web/lib/compile.mjs` (the server compiles every effect).
- [effects/README.md](../effects/README.md) covers how effects are built and published.
- This guide is `docs/shader-format.md`. The Studio site shows it as a page at
  [/guide](https://battery-alarm-effects-studio.vercel.app/guide) and as plain text at
  [/guide.md](https://battery-alarm-effects-studio.vercel.app/guide.md). `node --test web/lib/guide.test.mjs` checks its
  examples, on every change to it or to the Studio.
