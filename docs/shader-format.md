# Writing a ChargeAlarm effect shader

A guide for people and for AI agents. It is also on the Studio site, as a page at
[/guide](https://battery-alarm-effects-studio.vercel.app/guide) and as plain text at
[/guide.md](https://battery-alarm-effects-studio.vercel.app/guide.md). It covers what an effect's code must look like, so that it compiles in the
Studio, on Android and (for effects built into the apps) on the Mac, and so that every setting shows up on the
Studio's **Controls** tab and on the phone.

The rules here are the ones the code checks. The checks live in `tools/effects/params.mjs` (controls),
`tools/effects/rules.mjs` (entry function, limits) and `web/lib/compile.mjs` (the server compiles every effect).
[effects/README.md](../effects/README.md) covers the build and publishing side.

## The short version

```glsl
uniform float p_size;   // @label("Size") @range(0.5, 2.0) @default(1.0)
// ...more controls, one per line...

vec4 myeffect() {              // "myeffect" is the effect's id
    vec2 uv = vUv;             // 0,0 is the TOP LEFT
    float a = smoothstep(0.5, 0.0, length(uv - 0.5) * p_size);
    return paint(vec3(0.2, 0.6, 1.0), a);
}
```

- The language is **GLSL ES 3.00** (WebGL2 / OpenGL ES 3.0). No `#version` line, no `main()`, no `out` variable:
  the engine adds those around your code.
- The code is **one entry function**, `vec4 <id>() { ... }`, written on one line exactly like that, at the start of the
  line, plus any helpers and constants it needs.
- It returns **premultiplied** colour. Build the result with `paint()` or `liveOut()` (below), not by hand.
- Settings are **controls**: `uniform <type> p_<name>; // @...` lines. Only those lines become controls.

## The entry function and the effect's id

Every effect has an **id**: lower-case letters and digits, starting with a letter (`rainonglass`). The Studio makes
it from the name you type ("Rain on glass" becomes `rainonglass`), and it does not change after that.

The entry function must be named after the id: `vec4 rainonglass() {`. This is required, not a style choice:

- The engine calls the effect through `#define EFFECT <id>` and then `EFFECT()`. A function with another name is never
  called, and the effect is refused with: `effect.glsl needs "vec4 <id>() {"`.
- On Android all built-in effects are joined into one shader file, so each entry (and each helper, see below) needs a
  name of its own.
- The Mac app's Metal code is translated from the text of `vec4 <id>() {`. That is why effects built into the apps
  must use this form.

The check is a plain text match: `vec4`, one space, the id, `()`, one space, `{`, at the start of a line. Write it
exactly so; `vec4 rainonglass(void){` or an indented line does not count.

When the Studio copies a built-in effect into a new draft ("Start from"), it renames the entry function for you.
If you paste code from elsewhere, rename the function to the id yourself.

### Shadertoy code (the one exception)

Code written for Shadertoy or a similar previewer can be pasted as it is, with no `vec4 <id>()` at all:

```glsl
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;      // 0,0 is the BOTTOM left here
    fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);
}
```

The build adds the entry itself. It gives `fragCoord` from the bottom left, as Shadertoy does, and maps
`iResolution`, `iTime`, `iFrame`, `iMouse` and `iChannel0`/`iChannel1` to the effect's own inputs. The colour is drawn
with full cover, as `paint(fragColor.rgb, 1.0)`.

This works in the Studio and on Android for effects **published online**. An effect **built into the apps**
(`"bundled": true`) still needs `vec4 <id>()`, because the Mac translation starts from it. If the file has both forms,
`vec4 <id>()` is used.

Prefer the native form for new effects: it can draw over other apps with see-through parts, and it reads the alarm's
own inputs (battery level, alert kind).

## Coordinates

`vUv` goes from 0 to 1 across the screen, with **0,0 at the top left**, so `vUv.y` grows downwards. This matches the
phones and the Mac. Shadertoy starts at the bottom left, so code that swaps `vUv` in for `fragCoord / iResolution.xy`
comes out upside down. Either flip it (`vec2(vUv.x, 1.0 - vUv.y)`) or paste it in Shadertoy form as above.

The screen is a phone held upright, so it is taller than wide. For round shapes, correct for that:

```glsl
vec2 p = (vUv - 0.5) * vec2(uSize.x / uSize.y, 1.0);   // circles stay round
```

## Inputs

| Name | Type | What it is |
| --- | --- | --- |
| `vUv` | `vec2` | Position on the screen, 0 to 1, top-left origin |
| `uSize` | `vec2` | Screen size in pixels |
| `uTime` | `float` | Seconds since the alarm started, already scaled by the Speed control |
| `uKind` | `float` | Which alert: `0.0` charged, `1.0` low battery |
| `uPercent` | `float` | Battery level, 0 to 100 |
| `uStrength` | `float` | 0.6 to 1.0, grows while the alarm is ignored |
| `uFade` | `float` | 0 to 1 as the alarm fades in. `paint()` and `liveOut()` apply it for you |
| `uLive` | `float` | Above 0.5 on the full-screen alarm, where you may change the picture behind (`scr`) |
| `uCursor` | `vec2` | A point in pixels from the top left. On phones it drifts slowly around the screen; in the Studio it stays in the middle |
| `uTex0`, `uTex1` | `sampler2D` | The effect's textures, picked on the Details tab from `shared/textures` (at most two) |
| `uScreen` | `sampler2D` | The picture behind the effect. Read it through `scr()` and `blurScr()` |
| `DETAIL` | define | The detail level, when the effect declares `@detail` (below) |

Compare `uKind` with a margin (`uKind > 0.5`), not with `==`.

## Returning colour

| Helper | Use it when |
| --- | --- |
| `paint(vec3 colour, float alpha)` | Drawing over other apps. Where `alpha` is 0 the phone shows through |
| `liveOut(vec3 colour, float cover)` | `uLive > 0.5`: replacing the picture behind with a changed copy of it |
| `scr(vec2 uv)` | The colour of the picture behind at `uv` |
| `blurScr(vec2 uv, float radius)` | The same, blurred by `radius` pixels |

A common pattern handles both:

```glsl
if (uLive > 0.5) return liveOut(mix(scr(uv), col, sat(glow)), 1.0);
return paint(col, glow);
```

The engine multiplies the result by the **Intensity** control. Every effect has **Speed** and **Intensity** without
declaring them, so do not name a control `p_speed` or `p_intensity`.

## Shared helpers

`effects/lib/common.glsl` is part of every effect. Use these instead of writing your own copies:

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

Read the file for the full list before writing a helper of your own.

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
- **Helper names**: give helpers a prefix from the effect's id (`rain_drop`, not `drop`), because built-in effects share
  one file on Android and the Mac.
- **Helpers may not read inputs** (`uTime`, `uSize`, `vUv`, `uKind`, the textures...) in effects built into the apps:
  pass the values in as arguments. Only the entry function reads them. The Mac translation needs this.
- Stick to the common subset for built-in effects: `float`, `int`, `vec2/3/4`, `mix`, `smoothstep`, `fract`, `floor`,
  `atan(y, x)`, `mod(x, y)`, `const` tables at the top of the file.
- Phones are slower and less precise than a computer. Keep heavy effects behind `@detail`, and check the frame times
  on the Review page.

## A complete example

An effect with the id `pulsering`: a ring that pulses around the battery level, green for the charged alert and
orange for the low battery alert. It uses every kind of control.

```glsl
uniform float p_width;  // @label("Ring width") @range(0.01, 0.2) @default(0.06) @step(0.005)
uniform vec2  p_centre; // @label("Position") @range(0.2, 0.8) @default(0.5, 0.45)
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
        vec2 at = vec2(hash(vec2(fi, 1.0)), fract(hash(vec2(fi, 2.0)) - t * 0.1));
        s += smoothstep(0.01, 0.0, length(p - at));
    }
    return s;
}

vec4 pulsering() {
    vec2 uv = vUv;
    vec2 p = (uv - p_centre) * vec2(uSize.x / uSize.y, 1.0);   // round on a tall screen
    float level = uPercent / 100.0;
    float radius = 0.1 + 0.25 * level + 0.02 * sin(uTime * 3.0);
    float d = length(p);
    float shape = p_style == 0 ? smoothstep(p_width, 0.0, abs(d - radius))
                               : smoothstep(radius, radius - p_width, d);
    vec3 col = uKind > 0.5 ? vec3(1.0, 0.5, 0.15) : p_tint;
    float a = shape * uStrength;
    if (p_sparks) a += pulsering_sparks(uv, uTime);
    if (uLive > 0.5) return liveOut(mix(scr(uv), col, sat(a)), 1.0);
    return paint(col, a);
}
```

This code passes the same checks the Studio runs: `node --test web/lib/guide.test.mjs` checks the examples in this guide, on every change to it or to the Studio.

## Checklist for an agent

Before you hand an effect over:

1. The entry is `vec4 <id>() {` with the effect's exact id, at the start of a line (or the file is Shadertoy
   `mainImage` code meant only for online use).
2. Every setting that should be adjustable is a `uniform ... p_<name>; // @...` line with the settings this guide
   lists, one per line, and nothing else is declared as a uniform.
3. Defaults sit inside their ranges, colours are 0 to 1, a choice's default is an option's number from 0.
4. Loops have fixed counts within the limits, helpers have the id as a prefix and read no inputs.
5. The result comes from `paint()` or `liveOut()`, and position code expects 0,0 at the top left.
6. It plays in the Studio with no errors under the code, and every control shows on the Controls tab.
