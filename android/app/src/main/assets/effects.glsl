// Screen effects, ported from macos/Sources/ShaderEffects.swift (keep the two in step).
// EffectView.kt puts "#version 300 es" and "#define EFFECT <name>" in front of this file.
//
// uLive = 1: uScreen is a picture behind the effect, which the effect may bend or blur.
// uLive = 0: the effect is painted on top of whatever is below (other apps).

precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uTime, uStrength, uFade, uKind, uPercent, uLive;
uniform vec2 uCursor;
uniform sampler2D uTex0, uTex1, uScreen;

in vec2 vUv;          // top-left origin
out vec4 fragColor;

float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sat(vec3 x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x * x; }

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
vec2 hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
}
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; }
    return s;
}
// Distance to nearest and second-nearest cell point.
vec2 voronoi(vec2 p) {
    vec2 n = floor(p), f = fract(p); float a = 8.0, b = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(i, j), r = g + hash2(n + g) - f; float d = dot(r, r);
        if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
    }
    return vec2(sqrt(a), sqrt(b));
}

// 0 in the middle of the screen, 1 at the edges (screen-shaped oval).
float edge(vec2 uv) { vec2 d = (uv - 0.5) * 2.0; return length(d * vec2(1.0, 0.9)) / 1.27; }

// Painted-on result (premultiplied alpha).
vec4 paint(vec3 c, float a) { a = sat(a) * uFade; return vec4(c * a, a); }

vec3 scr(vec2 uv) { return texture(uScreen, uv).rgb; }
vec3 blurScr(vec2 uv, float r) {
    vec3 c = vec3(0);
    for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996, d = sqrt((float(i) + 0.5) / 12.0) * r;
        c += texture(uScreen, uv + vec2(cos(a), sin(a)) * d / uSize).rgb;
    }
    return c / 12.0;
}
// Shows a changed copy of the picture where `cover` > 0, transparent elsewhere.
vec4 liveOut(vec3 c, float cover) { float a = sat(cover) * uFade; return vec4(c * a, a); }

vec4 danger() {
    vec2 uv = vUv;
    float beat = sq(0.5 - 0.5 * cos(uTime * 5.0));
    float n = fbm(uv * 4.0 + vec2(0, uTime * 0.4));
    float e = edge(uv) + (n - 0.5) * 0.25;
    float glow = smoothstep(0.55 - 0.15 * beat, 1.05, e);
    vec3 col = mix(vec3(0.5, 0, 0), vec3(1, 0.15, 0.05), glow);
    float ang = atan(uv.y - 0.5, uv.x - 0.5);
    float sweep = pow(max(0.0, 0.5 + 0.5 * cos(ang - uTime * 3.0)), 8.0);
    float a = (glow * (0.45 + 0.45 * beat) + sweep * smoothstep(0.75, 1.1, e) * 0.5) * uStrength * 1.35;
    a *= 0.9 + 0.1 * sin(uv.y * uSize.y * 1.5);
    if (uLive > 0.5) {
        float k = glow * 0.006 * (0.5 + beat);
        vec2 d = (uv - 0.5) * k;
        vec3 base = vec3(scr(uv + d).r, scr(uv).g, scr(uv - d).b);
        return liveOut(mix(base, col + sweep * 0.3, sat(a)), max(glow, sat(a)));
    }
    return paint(col + sweep * 0.3, a);
}

vec4 radiation() {
    vec2 uv = vUv, asp = uSize / uSize.y, p = uv * asp;
    float t = uTime;
    // Two layers of domain-warped toxic gas rolling in from the edges.
    vec2 q = vec2(fbm(p * 1.6 + t * 0.06), fbm(p * 1.6 + vec2(5.2, 1.3) - t * 0.05));
    vec2 r = vec2(fbm(p * 1.6 + 4.0 * q + vec2(1.7, 9.2) + t * 0.12), fbm(p * 1.6 + 4.0 * q + vec2(8.3, 2.8) - t * 0.1));
    float gas = fbm(p * 1.6 + 4.0 * r);
    float e = edge(uv);
    float mask = smoothstep(0.35, 1.0, e + (gas - 0.5) * 0.7);
    vec3 col = mix(vec3(0.08, 0.3, 0.02), vec3(0.55, 1.0, 0.15), smoothstep(0.3, 0.85, gas));
    col = mix(col, vec3(0.85, 1.0, 0.3), sq(sq(gas)));
    // Soft glowing motes drifting upward.
    float motes = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 9.0 + float(l) * 7.0;
        vec2 g = p * sc + vec2(0, t * (0.35 + float(l) * 0.2) * sc * 0.1);
        vec2 c = floor(g), f = fract(g) - 0.5;
        vec2 o = (hash2(c) - 0.5) * 0.6;
        float alive = step(0.82, hash(c + 3.1));
        float tw = 0.5 + 0.5 * sin(t * 3.0 + hash(c) * 6.28);
        motes += alive * tw * exp(-dot(f - o, f - o) * 140.0);
    }
    motes *= smoothstep(0.3, 0.9, e);
    float pulse = 0.8 + 0.2 * sin(t * 2.0);
    float a = mask * 0.85 * pulse * uStrength;
    if (uLive > 0.5) {
        vec2 w = (vec2(fbm(p * 5.0 + t), fbm(p * 5.0 - t)) - 0.5) * 0.012 * mask;
        vec3 base = scr(uv + w);
        base = mix(base, base * vec3(0.7, 1.15, 0.6), mask);
        return liveOut(mix(base, col, a * 0.8) + vec3(0.6, 1, 0.3) * motes, max(mask, motes));
    }
    return paint(col + vec3(0.6, 1, 0.3) * motes, a + motes);
}

// ---- Dark magic: green flames, a turning rune sigil, rising embers. ----

float segDist(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * sat(dot(pa, ba) / dot(ba, ba)));
}

// Elder Futhark runes (a public-domain historical alphabet) as straight strokes,
// in a 0.6 x 1 glyph box with y pointing outward from the circle.
// Order: f u th a r k g w h n i j ei p z s t b e m l ng d o.
const vec4 RUNE_STROKES[77] = vec4[77](
    vec4(0.1,0,0.1,1), vec4(0.1,0.55,0.5,0.85), vec4(0.1,0.8,0.45,1), vec4(0.1,0,0.1,1), vec4(0.1,1,0.5,0.7),
    vec4(0.5,0.7,0.5,0), vec4(0.1,0,0.1,1), vec4(0.1,0.75,0.45,0.5), vec4(0.45,0.5,0.1,0.25), vec4(0.1,0,0.1,1),
    vec4(0.1,1,0.45,0.75), vec4(0.1,0.75,0.45,0.5), vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.8), vec4(0.45,0.8,0.1,0.55),
    vec4(0.1,0.55,0.45,0), vec4(0.45,1,0.1,0.75), vec4(0.1,0.75,0.45,0.5), vec4(0.05,1,0.55,0), vec4(0.55,1,0.05,0),
    vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.8), vec4(0.45,0.8,0.1,0.6), vec4(0.1,0,0.1,1), vec4(0.5,0,0.5,1),
    vec4(0.1,0.7,0.5,0.4), vec4(0.3,0,0.3,1), vec4(0.1,0.65,0.5,0.4), vec4(0.3,0,0.3,1), vec4(0.25,1,0.05,0.75),
    vec4(0.05,0.75,0.25,0.5), vec4(0.35,0.5,0.55,0.25), vec4(0.55,0.25,0.35,0), vec4(0.3,0,0.3,1), vec4(0.3,1,0.5,0.85),
    vec4(0.3,0,0.1,0.15), vec4(0.1,0,0.1,1), vec4(0.1,1,0.4,0.75), vec4(0.4,0.75,0.5,0.95), vec4(0.1,0,0.4,0.25),
    vec4(0.4,0.25,0.5,0.05), vec4(0.3,0,0.3,1), vec4(0.3,0.6,0.05,0.95), vec4(0.3,0.6,0.55,0.95), vec4(0.45,1,0.1,0.7),
    vec4(0.1,0.7,0.45,0.35), vec4(0.45,0.35,0.1,0), vec4(0.3,0,0.3,1), vec4(0.3,1,0.05,0.7), vec4(0.3,1,0.55,0.7),
    vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.75), vec4(0.45,0.75,0.1,0.5), vec4(0.1,0.5,0.45,0.25), vec4(0.45,0.25,0.1,0),
    vec4(0.1,0,0.1,1), vec4(0.5,0,0.5,1), vec4(0.1,1,0.3,0.7), vec4(0.3,0.7,0.5,1), vec4(0.1,0,0.1,1),
    vec4(0.5,0,0.5,1), vec4(0.1,1,0.5,0.6), vec4(0.5,1,0.1,0.6), vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.75),
    vec4(0.3,0.85,0.55,0.5), vec4(0.55,0.5,0.3,0.15), vec4(0.3,0.15,0.05,0.5), vec4(0.05,0.5,0.3,0.85), vec4(0.05,0,0.05,1),
    vec4(0.55,0,0.55,1), vec4(0.05,1,0.55,0), vec4(0.55,1,0.05,0), vec4(0.3,1,0.55,0.72), vec4(0.3,1,0.05,0.72),
    vec4(0.55,0.72,0,0), vec4(0.05,0.72,0.6,0));
const int RUNE_START[25] = int[25](0,3,6,9,12,16,18,20,23,26,28,29,33,36,41,44,47,50,55,59,63,65,69,73,77);
// The ring spells "CHARGE . ME . PLUG . IN ." (-1 is a word divider).
const int RUNE_PHRASE[18] = int[18](5,8,3,4,6,18,-1,19,18,-1,13,20,1,6,-1,10,9,-1);

float runeDist(int rune, vec2 g) {
    if (rune < 0) return min(length(g - vec2(0.3, 0.35)), length(g - vec2(0.3, 0.65))) - 0.04;
    float d = 1e3;
    for (int i = RUNE_START[rune]; i < RUNE_START[rune + 1]; i++)
        d = min(d, segDist(g, RUNE_STROKES[i].xy, RUNE_STROKES[i].zw));
    return d;
}

// Distance to the outline of a square with corners on a circle of radius `rad`.
float squareDist(vec2 p, float rot, float rad) {
    float cs = cos(rot), sn = sin(rot);
    vec2 q = abs(vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs));
    float h = rad * 0.7071;
    return abs(max(q.x, q.y) - h) + max(0.0, min(q.x, q.y) - h);
}

vec4 darkmagic() {
    vec2 uv = vUv, asp = uSize / uSize.y, p = uv * asp;
    float t = uTime;
    float grow = smoothstep(0.0, 3.0, t);
    float e = edge(uv);
    float fit = min(asp.x, 1.0);          // keeps the circle inside a tall phone screen

    // Green fire rising from the edges (y = 1 is the bottom of the screen).
    vec2 fp = p * vec2(3.0, 2.2) / sqrt(fit);
    vec2 w = vec2(fbm(fp + vec2(0, t * 0.9)), fbm(fp + vec2(3.1, t * 1.2)));
    float flame = fbm(fp * 1.4 + w * 2.0 + vec2(0, t * 1.7));
    float reach = e + (flame - 0.5) * 0.95 + uv.y * 0.18;
    float fire = smoothstep(0.74 + 0.3 * (1.0 - grow), 1.12, reach);
    float lick = fbm(fp * 4.0 + w * 3.0 + vec2(0, t * 2.6));
    fire = sat(fire * (0.6 + 0.8 * lick));
    vec3 fcol = mix(vec3(0.0, 0.08, 0.02), vec3(0.08, 0.75, 0.18), smoothstep(0.1, 0.6, fire));
    fcol = mix(fcol, vec3(0.55, 1.0, 0.45), smoothstep(0.8, 1.0, fire));
    float fireA = smoothstep(0.0, 0.45, fire) * 0.92;

    // Rune band between two circles, turning slowly.
    vec2 c = (uv - 0.5) * asp / fit;
    float r = length(c), ang = atan(c.y, c.x);
    float R0 = 0.33, R1 = 0.40;
    float ring = exp(-sq((r - R0) / 0.0028)) + exp(-sq((r - R1) / 0.0028)) + 0.6 * exp(-sq((r - 0.44) / 0.0022));
    float a1 = ang + t * 0.18;
    float segs = 36.0;
    float pos = (a1 / 6.2831853 + 0.5) * segs;
    float n = floor(pos), lx = fract(pos), ly = (r - R0) / (R1 - R0);
    float rune = 0.0;
    if (ly > 0.0 && ly < 1.0) {
        float arcLen = 6.2831853 * r / segs, gh = (R1 - R0) * 0.72;
        vec2 g = vec2((lx - 0.5) * arcLen / gh + 0.3, (ly - 0.14) / 0.72);
        int idx = int(mod(n, 18.0));
        float d = runeDist(RUNE_PHRASE[idx], g);
        rune = (1.0 - smoothstep(0.045, 0.095, d)) + 0.35 * exp(-d * d * 80.0);
        float chant = pow(max(0.0, 0.5 + 0.5 * cos(6.2831853 * (n / 18.0 - t * 0.35))), 6.0);
        rune *= 0.65 + 0.9 * chant;
    }
    // Square-based sigil: two crossed squares, an inner circle and a small square.
    float sq1 = squareDist(c, -t * 0.12, R0);
    float sq2 = squareDist(c, -t * 0.12 + 0.7853982, R0);
    float sq3 = squareDist(c, t * 0.3, R0 * 0.38);
    float sq4 = squareDist(c, t * 0.3 + 0.7853982, R0 * 0.38);
    float inner = abs(r - R0 * 0.7071);
    float core = abs(r - R0 * 0.2);
    float lines = 1.5 * exp(-sq(min(sq1, sq2) / 0.0035)) + 1.2 * exp(-sq(min(sq3, sq4) / 0.003))
                + 0.7 * exp(-sq(inner / 0.0022)) + 0.6 * exp(-sq(core / 0.002));
    float sweep = fract(ang / 6.2831853 + 0.25);
    float drawn = smoothstep(sweep - 0.02, sweep, t / 2.0);
    float circle = (ring + rune * 0.9 + lines) * drawn;
    float pulse = 0.7 + 0.3 * sin(t * 3.0);
    float glow = exp(-sq((r - 0.365) / 0.08)) * 0.12 * smoothstep(0.5, 3.0, t);
    circle *= pulse;
    // Pulse waves rippling out from the sigil.
    for (int k = 0; k < 2; k++) {
        float ph = fract(t / 2.2 + float(k) * 0.5);
        float rw = R1 + ph * 0.7;
        circle += exp(-sq((r - rw) / (0.004 + 0.02 * ph))) * (1.0 - ph) * 0.5 * smoothstep(1.0, 2.5, t);
    }
    // Sparks spiralling into the sigil.
    float spiral = 0.0;
    for (int k = 0; k < 28; k++) {
        float h = hash(vec2(k, 41));
        float life = fract(t * (0.18 + 0.1 * h) + h);
        float rad = mix(0.95, R1, life);
        float an = h * 6.2831853 + life * 3.5;
        vec2 sp = vec2(cos(an), sin(an)) * rad;
        float d2 = dot(c - sp, c - sp);
        spiral += exp(-d2 * 9000.0) * sin(life * 3.14159) * 1.4 + exp(-d2 * 900.0) * sin(life * 3.14159) * 0.15;
    }
    circle += spiral * smoothstep(0.5, 2.0, t);

    // Embers drifting up.
    float motes = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 8.0 + float(l) * 6.0;
        vec2 g = p * sc + vec2(sin(p.y * 6.0 + t) * 0.3, t * (0.5 + float(l) * 0.25) * sc * 0.1);
        vec2 cc = floor(g), f = fract(g) - 0.5;
        vec2 o = (hash2(cc) - 0.5) * 0.6;
        float alive = step(0.8, hash(cc + 5.3));
        float tw = 0.5 + 0.5 * sin(t * 4.0 + hash(cc) * 6.28);
        motes += alive * tw * exp(-dot(f - o, f - o) * 160.0);
    }
    motes *= smoothstep(0.25, 0.85, e) * grow;

    // Dark orbs, like doom magic: few of them, each born big, drifting up while it
    // shrinks and fades away, like the green fire's embers.
    float tar = 0.0, rim = 0.0, shine = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 2.4 + float(l) * 1.8;
        vec2 g = p * sc / fit;
        vec2 cc = floor(g), f = fract(g) - 0.5;
        float h = hash(cc + 9.1 + float(l) * 5.0);
        float alive = step(0.78, h);
        float life = fract(t * (0.12 + 0.08 * hash(cc + 2.2)) + hash(cc + 4.4));
        float shrink = 1.0 - life;
        float rad = (0.06 + 0.2 * hash(cc + 3.7)) * (0.15 + 0.85 * shrink);
        vec2 o = (hash2(cc + float(l) * 7.0) - 0.5) * 0.3 + vec2(sin(life * 6.0 + h * 6.28) * 0.06, -life * 0.35 + 0.15);
        vec2 q = f - o;
        float d = length(q);
        float fade = smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.55, life);
        float body = smoothstep(rad, rad * 0.7, d) * 0.85 * fade;
        tar = max(tar, alive * body);
        rim += alive * exp(-sq((d - rad) / 0.012)) * 0.7 * fade;
        vec2 hl = q - vec2(-rad * 0.35, -rad * 0.4);
        shine += alive * exp(-dot(hl, hl) / (rad * rad * 0.05 + 1e-4)) * 0.35 * fade;
    }
    tar = sat(tar) * smoothstep(0.5, 2.5, t);
    rim = sat(rim) * smoothstep(0.5, 2.5, t);
    shine = sat(shine) * smoothstep(0.5, 2.5, t);

    vec3 green = vec3(0.35, 1.0, 0.45);
    vec3 magic = green * (circle + glow) + vec3(0.5, 1.0, 0.5) * motes;
    if (uLive > 0.5) {
        float sw = 0.06 * grow * exp(-r * 3.0) * sin(t * 0.7);
        float cs = cos(sw), sn = sin(sw);
        vec2 rc = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
        vec3 base = scr(rc * fit / asp + 0.5);
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        vec3 cursed = lum * vec3(0.35, 0.85, 0.45) * (1.0 - 0.55 * smoothstep(0.4, 1.1, e));
        base = mix(base, cursed, 0.8 * grow);
        return liveOut(sat(mix(mix(base, fcol, fireA), vec3(0.0, 0.025, 0.01), tar * 0.8) + magic), max(grow, max(fireA, tar * 0.88)));
    }
    float shade = smoothstep(0.3, 1.1, e) * 0.55 * grow;
    float a = max(fireA, shade);
    vec3 col = mix(vec3(0.0, 0.05, 0.01), fcol, fireA / max(a, 1e-3));
    float add = sat(circle + glow + motes);
    vec3 lit = mix(col, green * 1.1, add / max(a + add, 1e-3));
    float cover = a + add;
    // Tar sits under the glowing lines: darken what is behind, then keep the lines on top.
    lit = mix(lit, vec3(0.0, 0.025, 0.01), tar * 0.8 * (1.0 - sat(add)));
    cover = max(cover, tar * 0.75);
    return paint(lit, cover);
}

// ---- Chaos magic: crimson energy that coils in from the edges, turning hex sigils, red sparks. ----

vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }

// Distance to the outline of a regular hexagon (flat sides) with inner radius r.
float hexLine(vec2 p, float r) {
    p = abs(p);
    float d = max(dot(p, vec2(0.8660254, 0.5)), p.y);
    return abs(d - r);
}

vec4 chaosmagic() {
    vec2 uv = vUv, asp = uSize / uSize.y;
    float t = uTime;
    float grow = smoothstep(0.0, 2.5, t);
    float e = edge(uv);
    float fit = min(asp.x, 1.0);
    vec2 c = (uv - 0.5) * asp / fit;
    float r = length(c), ang = atan(c.y, c.x);

    // Plasma that curls around the middle and slowly turns.
    vec2 q = rot2(c, 0.5 * sin(t * 0.25) + r * 0.6) * 2.2;
    vec2 w = vec2(fbm(q + vec2(t * 0.22, 0.0)), fbm(q + vec2(5.2, t * 0.27)));
    float plasma = fbm(q + 2.4 * w + vec2(0.0, -t * 0.18));
    float rim = smoothstep(0.2, 1.0, e);
    float mist = rim * (0.35 + 0.95 * plasma);

    // Thin, bright energy threads where the plasma crosses a level.
    float th1 = exp(-sq((plasma - 0.52) / 0.03));
    float th2 = exp(-sq((fbm(q * 1.6 + 3.0 * w + vec2(t * 0.3, 1.3)) - 0.5) / 0.028));
    float threads = (th1 + 0.8 * th2) * (0.2 + 1.1 * rim);

    // Turning hexagon sigils: three outlines, a tiny one and spokes.
    float pulse = 0.75 + 0.25 * sin(t * 3.0);
    float h1 = hexLine(rot2(c, t * 0.16), 0.33);
    float h2 = hexLine(rot2(c, -t * 0.22 + 0.5236), 0.33);
    float h3 = hexLine(rot2(c, t * 0.3), 0.18);
    float sigil = 1.2 * exp(-sq(h1 / 0.004)) + 1.2 * exp(-sq(h2 / 0.004)) + 0.9 * exp(-sq(h3 / 0.003));
    sigil += 0.7 * exp(-sq((r - 0.43) / 0.003)) + 0.5 * exp(-sq((r - 0.46) / 0.0022));
    float spokes = pow(max(0.0, cos((ang + t * 0.12) * 6.0)), 40.0) * exp(-sq((r - 0.38) / 0.05));
    sigil += 0.8 * spokes;
    float sweep = fract(ang / 6.2831853 + 0.25);
    sigil *= smoothstep(sweep - 0.02, sweep, t / 2.0) * pulse;
    for (int k = 0; k < 2; k++) {
        float ph = fract(t / 2.4 + float(k) * 0.5);
        sigil += exp(-sq((r - (0.46 + ph * 0.7)) / (0.004 + 0.02 * ph))) * (1.0 - ph) * 0.5 * smoothstep(1.0, 2.5, t);
    }

    // Small hexagons breaking loose and floating up.
    float hexes = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 3.0 + float(l) * 2.2;
        vec2 g = c * sc + vec2(0.0, t * (0.25 + float(l) * 0.15));
        vec2 cc = floor(g), f = fract(g) - 0.5;
        float h = hash(cc + 7.0 + float(l) * 3.0);
        float alive = step(0.82, h);
        float tw = 0.5 + 0.5 * sin(t * 2.0 + h * 40.0);
        float hs = 0.12 + 0.1 * hash(cc + 1.3);
        hexes += alive * tw * exp(-sq(hexLine(rot2(f, h * 6.0 + t * 0.5), hs) / 0.012)) * rim;
    }

    // Red sparks orbiting inward.
    float sparks = 0.0;
    for (int k = 0; k < 30; k++) {
        float h = hash(vec2(float(k), 17.0));
        float life = fract(t * (0.15 + 0.12 * h) + h);
        float rad = mix(1.1, 0.3, life);
        float an = h * 6.2831853 + life * 4.0;
        vec2 sp = vec2(cos(an), sin(an)) * rad * vec2(fit < 1.0 ? 0.62 : 1.0, 1.0);
        vec2 dd = c - sp;
        sparks += exp(-dot(dd, dd) * 7000.0) * sin(life * 3.14159) * 1.5 + exp(-dot(dd, dd) * 700.0) * sin(life * 3.14159) * 0.12;
    }
    sparks *= smoothstep(0.4, 2.0, t);

    float energy = (threads * 0.9 + hexes * 0.8) * grow;
    vec3 dark = vec3(0.2, 0.0, 0.03), red = vec3(0.95, 0.05, 0.14), hot = vec3(1.0, 0.55, 0.68);
    vec3 fcol = dark + red * (mist * 0.9 + energy * 0.7) + hot * (energy * energy * 0.5);
    float fireA = sat(mist * 0.85 + energy * 0.8) * grow;
    vec3 glowc = red * 1.1 + hot * 0.35;
    float lines = sat(sigil + sparks);

    if (uLive > 0.5) {
        float k = 0.012 * grow * rim;
        vec3 base = scr(uv + k * vec2(cos(ang + t * 0.6), sin(ang + t * 0.6)));
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        base = mix(base, lum * vec3(1.0, 0.35, 0.42), 0.7 * grow);
        return liveOut(sat(mix(base, fcol, fireA * 0.9) + glowc * lines), max(grow, fireA));
    }
    float shade = smoothstep(0.3, 1.1, e) * 0.55 * grow;
    float a = max(fireA, shade);
    vec3 col = mix(vec3(0.06, 0.0, 0.01), fcol, fireA / max(a, 1e-3));
    vec3 lit = mix(col, glowc, lines / max(a + lines, 1e-3));
    return paint(lit, a + lines);
}

// ---- Sorcerer magic: golden-orange mandalas, a turning sigil and a shower of sling-ring sparks. ----

// Distance to the outline of a regular n-sided polygon with inner radius `rad`.
float polyLine(vec2 c, float n, float rad, float rot) {
    float r = length(c), a = atan(c.y, c.x) - rot, sec = 6.2831853 / n;
    float x = a + sec * 0.5;
    x = sec * fract(x / sec) - sec * 0.5;
    return abs(r * cos(x) - rad * cos(sec * 0.5));
}

// One mandala, radius about 0.47 around the origin.
float mandala(vec2 c, float t, float seed) {
    float r = length(c), ang = atan(c.y, c.x);
    float m = 1.2 * exp(-sq((r - 0.47) / 0.004)) + 0.8 * exp(-sq((r - 0.44) / 0.0025))
            + 0.9 * exp(-sq((r - 0.31) / 0.003)) + 0.6 * exp(-sq((r - 0.12) / 0.003));
    // Tick ring and a dashed ring turning the other way.
    float tick = step(0.55, fract((ang + t * 0.1) * 48.0 / 6.2831853));
    m += 0.7 * tick * exp(-sq((r - 0.415) / 0.011));
    float dash = step(0.35, fract((ang - t * 0.22) * 12.0 / 6.2831853));
    m += 0.9 * dash * exp(-sq((r - 0.345) / 0.005));
    // Hexagram of two turning triangles, an octagon and a turning square in the heart.
    float tri = min(polyLine(c, 3.0, 0.15, t * 0.2), polyLine(c, 3.0, 0.15, t * 0.2 + 1.0471976)) ;
    m += 1.3 * exp(-sq(tri / 0.0035)) * step(r, 0.31);
    m += 0.9 * exp(-sq(polyLine(c, 8.0, 0.2, -t * 0.3) / 0.003)) * step(r, 0.24);
    m += 0.8 * exp(-sq(polyLine(c, 4.0, 0.07, t * 0.5) / 0.0025));
    // Sigil marks in a band: an upright stroke with a crossbar at a changing height.
    float seg = 24.0, pos = (fract(ang / 6.2831853 + t * 0.012) ) * seg;
    float n = floor(pos), lx = fract(pos) - 0.5, ly = (r - 0.375) / 0.025;
    if (ly > 0.0 && ly < 1.0) {
        float h = hash(vec2(n, seed));
        float bar = exp(-sq(lx / 0.05)) * step(0.08, ly) * step(ly, 0.92);
        float cross = exp(-sq((ly - (0.25 + 0.5 * h)) / 0.09)) * step(abs(lx), 0.28);
        float diag = exp(-sq((ly - 0.5 - lx * (h - 0.5) * 2.0) / 0.09)) * step(0.5, h) * step(abs(lx), 0.3);
        m += 0.8 * (bar + cross * 0.8 + diag * 0.7);
    }
    return m;
}

vec4 sorcerermagic() {
    vec2 uv = vUv, asp = uSize / uSize.y;
    float t = uTime;
    float grow = smoothstep(0.0, 2.5, t);
    float e = edge(uv);
    float fit = min(asp.x, 1.0);
    vec2 c = (uv - 0.5) * asp / fit;
    float r = length(c);

    // The big mandala behind the text, and two small ones turning the other way.
    float draw = smoothstep(0.0, 2.0, t);
    float sweep = fract(atan(c.y, c.x) / 6.2831853 + 0.25);
    float reveal = smoothstep(sweep - 0.02, sweep, t / 1.6);
    float pulse = 0.8 + 0.2 * sin(t * 2.6);
    float m = mandala(c, t, 3.0) * reveal * pulse;
    vec2 s1 = (vec2(0.16, 0.12) - 0.5) * asp / fit, s2 = (vec2(0.86, 0.88) - 0.5) * asp / fit;
    float sm = 0.45 * mandala((c - s1) * 2.6, -t * 1.3, 8.0) + 0.45 * mandala((c - s2) * 2.2, -t, 5.0);
    m += sm * draw;

    // A warm glow behind the rings, and fire-lit edges.
    float glow = exp(-sq((r - 0.4) / 0.14)) * 0.16 * draw;
    float fl = fbm(c * 3.0 + vec2(0.0, -t * 0.7));
    float edgeFire = smoothstep(0.55, 1.1, e + (fl - 0.5) * 0.5) * (0.6 + 0.6 * fl) * grow;

    // Sparks thrown off the turning ring, flying out with a short streak.
    float sparks = 0.0;
    for (int k = 0; k < 44; k++) {
        float h = hash(vec2(float(k), 29.0));
        float life = fract(t * (0.35 + 0.4 * h) + hash(vec2(float(k), 3.0)));
        float a0 = h * 6.2831853 + t * 0.7;
        vec2 dir = vec2(cos(a0 + 0.9), sin(a0 + 0.9)) * 0.55 + vec2(cos(a0), sin(a0)) * 0.9 + vec2(0.0, 0.25 * life);
        vec2 sp = vec2(cos(a0), sin(a0)) * 0.46 + dir * life * 0.55;
        float dd = segDist(c, sp, sp - normalize(dir) * (0.025 + 0.05 * (1.0 - life)));
        sparks += exp(-dd * dd * 90000.0) * (1.0 - life) * 1.3 + exp(-dd * dd * 2500.0) * (1.0 - life) * 0.12;
    }
    sparks *= smoothstep(0.3, 1.6, t);

    vec3 orange = vec3(1.0, 0.5, 0.06), gold = vec3(1.0, 0.82, 0.32), ember = vec3(0.85, 0.2, 0.02);
    vec3 fcol = mix(vec3(0.12, 0.03, 0.0), ember, smoothstep(0.0, 0.5, edgeFire));
    fcol = mix(fcol, orange, smoothstep(0.5, 1.0, edgeFire));
    float fireA = sat(edgeFire) * 0.85;
    vec3 lineCol = mix(orange, gold, sat(m * 0.5)) * 1.1;
    float lines = sat(m + glow + sparks);

    if (uLive > 0.5) {
        float sw = 0.05 * grow * exp(-r * 3.0) * sin(t * 0.6);
        vec3 base = scr(uv + sw * vec2(c.y, -c.x));
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        base = mix(base, lum * vec3(1.0, 0.72, 0.4), 0.7 * grow);
        return liveOut(sat(mix(base, fcol, fireA) + lineCol * lines + gold * sparks * 0.3), max(grow, fireA));
    }
    float shade = smoothstep(0.3, 1.1, e) * 0.5 * grow;
    float a = max(fireA, shade);
    vec3 col = mix(vec3(0.07, 0.02, 0.0), fcol, fireA / max(a, 1e-3));
    vec3 lit = mix(col, lineCol, lines / max(a + lines, 1e-3));
    return paint(lit, a + lines);
}

// Frozen: looking through a thick, uneven sheet of ice. uTex0 = frost, uTex1 = ice normals.
vec4 frozen() {
    vec2 uv = vUv, asp = uSize / uSize.y, p = uv * asp;
    float t = uTime;
    float amount = smoothstep(0.0, 4.0, t);

    vec2 c = (uv - 0.5) * vec2(1.0, 1.15);
    float rimD = length(c) * 1.55 + (fbm(p * 2.5) - 0.5) * 0.35 + (fbm(p * 9.0) - 0.5) * 0.1;
    float rim = smoothstep(0.45 + 0.35 * (1.0 - amount), 0.98, rimD);
    float crystals = dot(texture(uTex0, p * 0.7).rgb, vec3(0.3, 0.59, 0.11));
    rim = sat(rim * (0.8 + 0.4 * crystals));

    vec2 sp = vec2(p.x * 1.2 + p.y * 0.5, p.y * 0.35 - p.x * 0.15);
    vec3 nA = texture(uTex1, sp * 1.8).xyz * 2.0 - 1.0;
    vec2 streak = vec2(fbm(vec2(p.x * 2.0, p.y * 14.0)), fbm(vec2(p.x * 2.0 + 7.0, p.y * 14.0 + 3.0))) - 0.5;
    vec2 bend = (nA.xy * 0.010 + streak * 0.018) * amount * (0.6 + 0.6 * rim);

    vec3 tint = vec3(0.55, 0.80, 0.88);
    vec3 snow = vec3(0.86, 0.94, 0.97);
    float specks = step(0.997, hash(floor(uv * uSize / 2.0))) * amount;

    if (uLive > 0.5) {
        vec3 base = blurScr(uv + bend, 2.0 + 6.0 * rim);
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        vec3 iced = mix(base, lum * tint * 1.25 + tint * 0.18, 0.75);
        iced = mix(base, iced, amount);
        vec3 col = mix(iced, snow, rim * 0.92) + specks * 0.3;
        return liveOut(sat(col), max(amount, rim));
    }
    float a = amount * 0.45 + rim * 0.9 + specks * 0.4;
    return paint(mix(tint, snow, sat(rim)), a * uStrength / 0.72);
}

// uTex0 = cracks.
vec4 damaged() {
    vec2 uv = vUv, aspect = uSize / uSize.y;
    float t = uTime;
    float k = floor(t / 1.6), since = t - k * 1.6;
    float ang = hash(vec2(k, 3)) * 6.2831;
    vec2 from = 0.5 + vec2(cos(ang), sin(ang)) * 0.6;
    float hit = exp(-since * 3.0);
    float dir = sat(1.0 - length((uv - from) * aspect) / 1.2);
    float heart = pow(max(0.0, 0.5 - 0.5 * cos(t * 6.2831 * 1.1)), 3.0);
    float e = edge(uv) + (fbm(uv * 5.0) - 0.5) * 0.3;
    float vig = smoothstep(0.5, 1.05, e);
    vec3 blood = mix(vec3(0.35, 0, 0), vec3(0.85, 0.02, 0.02), vig);
    float a = vig * (0.55 + 0.25 * heart) + dir * dir * hit * 0.7;
    float c = 1.0 - texture(uTex0, uv * aspect * 0.9).r;
    float crackMask = (1.0 - smoothstep(0.3, 0.75, length((uv - vec2(0.12, 0.85)) * aspect)))
                    + (1.0 - smoothstep(0.2, 0.6, length((uv - vec2(0.9, 0.12)) * aspect)));
    float crack = smoothstep(0.25, 0.7, c) * sat(crackMask) * sat(uTime);
    vec3 col = mix(blood, vec3(1), crack * 0.8);
    float alpha = max(a, crack * 0.85) * uStrength;
    if (uLive > 0.5) {
        float daze = hit * 0.7 + vig * 0.4;
        vec2 off = vec2(0.008, 0.003) * daze;
        vec3 base = mix(blurScr(uv, 10.0 * daze), scr(uv + off), 0.4 * hit);
        return liveOut(mix(base, col, sat(alpha)), max(daze, sat(alpha)));
    }
    return paint(col, alpha);
}

vec4 oldtv() {
    vec2 uv = vUv, px = uv * uSize;
    float t = uTime;
    float seed = fract(t * 7.123) * 100.0;
    float grain = hash(px + seed) * 0.6 + hash(floor(px / 2.0) + seed * 1.7) * 0.4;
    float lines = 0.75 + 0.25 * sin(px.y * 3.14159 * 0.5);
    float roll = fract(t * 0.15);
    float band = exp(-sq((uv.y - roll) * 7.0));
    float jitter = (vnoise(vec2(px.y * 0.05, t * 40.0)) - 0.5) * (0.6 + 6.0 * band);
    float flicker = 0.9 + 0.1 * vnoise(vec2(t * 25.0, 1.0));
    float vig = smoothstep(0.6, 1.2, edge(uv));
    if (uLive > 0.5) {
        vec2 cc = uv - 0.5;
        vec2 cuv = 0.5 + cc * (1.0 + dot(cc, cc) * 0.12) + vec2(jitter / uSize.x, 0);
        vec2 o = vec2(1.5 / uSize.x, 0);
        vec3 base = vec3(scr(cuv + o).r, scr(cuv).g, scr(cuv - o).b);
        base = mix(base, vec3(dot(base, vec3(0.3, 0.59, 0.11))), 0.45) * vec3(1.0, 0.96, 0.85);
        base = base * lines * flicker + (grain - 0.5) * 0.28 + band * 0.08;
        float outside = step(1.0, max(abs(cuv.x - 0.5), abs(cuv.y - 0.5)) * 2.0);
        base = mix(base, vec3(0), max(vig * 0.85, outside));
        return liveOut(base, 1.0);
    }
    vec3 col = mix(vec3(grain), vec3(0), vig);
    float a = (0.12 + 0.3 * grain) * lines * flicker + band * 0.15;
    return paint(col + band * 0.2, max(a, vig * 0.85) * uStrength);
}

// One writhing lightning bolt from a to b. Both ends sit outside the screen.
float bolt(vec2 p, vec2 a, vec2 b, float t, float seed) {
    vec2 ab = b - a; float len = length(ab); vec2 dir = ab / len, side = vec2(-dir.y, dir.x);
    float k = dot(p - a, dir);
    float off = (fbm(vec2(k * 2.5 + seed, t * 3.0)) - 0.5) * 0.30
              + (fbm(vec2(k * 9.0 + seed * 3.1, t * 9.0)) - 0.5) * 0.07
              + (vnoise(vec2(k * 45.0 + seed, t * 30.0)) - 0.5) * 0.012;
    float d = abs(dot(p - a, side) - off);
    return 0.0009 / (d + 0.0006) + 0.01 / (d * 10.0 + 0.02) * 0.3;
}

// A point on the border of the screen, pushed a little outside it.
vec2 borderPoint(float side, float pos, vec2 asp) {
    float m = 0.08;
    if (side < 1.0) return vec2(pos * asp.x, -m);
    if (side < 2.0) return vec2(asp.x + m, pos);
    if (side < 3.0) return vec2(pos * asp.x, 1.0 + m);
    return vec2(-m, pos);
}

vec4 overload() {
    vec2 uv = vUv, asp = uSize / uSize.y, p = uv * asp;
    float t = uTime;
    vec3 blue = vec3(0.45, 0.75, 1.0);
    float lit = 0.0;
    for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float life = 0.6 + 0.4 * hash(vec2(fk, 9));
        float phase = t / life + fk * 0.41, id = floor(phase), f = fract(phase);
        float env = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.55, 1.0, f));
        float flick = 0.55 + 0.45 * vnoise(vec2(t * 35.0, fk));
        float s1 = floor(hash(vec2(id, fk)) * 4.0);
        float s2 = mod(s1 + 1.0 + floor(hash(vec2(id, fk + 5.0)) * 3.0), 4.0);
        vec2 a = borderPoint(s1, 0.1 + 0.8 * hash(vec2(id, fk + 20.0)), asp);
        vec2 b = borderPoint(s2, 0.1 + 0.8 * hash(vec2(id, fk + 40.0)), asp);
        lit += bolt(p, a, b, t, id * 13.0 + fk) * env * flick;
    }
    float e = edge(uv);
    float glow = smoothstep(0.7, 1.15, e + (fbm(p * 6.0 + t * 2.0) - 0.5) * 0.25) * (0.5 + 0.5 * vnoise(vec2(t * 12.0, 5.0)));
    vec3 col = mix(blue, vec3(1), sat(lit - 0.6));
    float a = glow * 0.4 + sat(lit);
    float flash = 0.06 * sat(max(0.0, lit - 2.0));
    if (uLive > 0.5) {
        float shake = sat(lit) * 0.003;
        vec3 base = scr(uv + vec2(vnoise(vec2(t * 50.0, 1.0)) - 0.5, vnoise(vec2(t * 50.0, 2.0)) - 0.5) * shake);
        vec3 c = mix(base, vec3(0.15, 0.35, 0.9), sat(a) * 0.55) + col * sat(lit - 0.3);
        return liveOut(c, sat(a + lit));
    }
    return paint(col, (a + flash) * uStrength);
}

vec4 water() {
    vec2 uv = vUv, asp = uSize / uSize.y, p = uv * asp;
    float t = uTime;
    float level = 1.0 - (uPercent / 100.0) * 0.9 * smoothstep(0.0, 3.0, t) * uFade;
    float x = uv.x * max(asp.x, 1.0);
    float h = sin(x * 5.1 + t * 1.3) * 0.010 + sin(x * 9.7 - t * 1.9) * 0.006 + sin(x * 21.0 + t * 3.1) * 0.0025
            + (fbm(vec2(x * 3.0, t * 0.6)) - 0.5) * 0.02;
    float surf = level + h;
    float below = smoothstep(surf - 0.0015, surf + 0.0015, uv.y);
    float depth = sat((uv.y - surf) / max(0.05, 1.0 - surf));
    vec2 c1 = voronoi(p * 7.0 + vec2(t * 0.25, t * 0.15));
    vec2 c2 = voronoi(p * 11.0 - vec2(t * 0.2, -t * 0.1));
    vec2 w = vec2(fbm(p * 3.0 + t * 0.2), fbm(p * 3.0 - t * 0.17)) * 1.5;
    float r1 = 1.0 - abs(fbm(p * 6.0 + w + t * 0.15) * 2.0 - 1.0);
    float r2 = 1.0 - abs(fbm(p * 9.0 - w + vec2(3, 7) - t * 0.12) * 2.0 - 1.0);
    float caus = pow(max(0.0, r1), 10.0) * 0.8 + pow(max(0.0, r2), 12.0) * 0.6;
    caus *= (1.0 - depth * 0.7);
    vec3 tint = uKind < 0.5 ? vec3(0.1, 0.55, 0.6) : vec3(0.75, 0.45, 0.15);
    // Bubbles rising.
    vec2 g = vec2(p.x * 22.0, p.y * 22.0 + t * 3.0);
    vec2 cell = floor(g);
    float id = hash(cell + 11.0);
    float sway = sin(t * 3.5 + id * 6.28) * 0.12;
    vec2 f = fract(g) - 0.5 - vec2((hash2(cell).x - 0.5) * 0.3 + sway, 0);
    float r = (0.06 + 0.09 * hash(cell + 2.0)) * (1.0 + 0.08 * sin(t * 12.0 + id * 20.0));
    float on = step(0.88, hash(cell + 7.0));
    float dd = length(f);
    float bub = on * ((1.0 - smoothstep(r - 0.03, r, dd)) * 0.2
                    + (1.0 - smoothstep(0.0, 0.02, abs(dd - r))) * 0.7
                    + (1.0 - smoothstep(0.0, r * 0.35, length(f + vec2(r * 0.35, r * 0.4)))) * 0.8);
    float meniscus = exp(-abs(uv.y - surf) * 600.0);
    if (uLive > 0.5) {
        vec2 bend = vec2(cos(x * 9.7 - t * 1.9), sin(p.y * 12.0 + t * 1.5)) * 0.004
                  + vec2(c1.x - 0.5, c2.x - 0.5) * 0.006;
        vec3 base = scr(uv + bend * below);
        vec3 wet = mix(base, base * tint * 1.6, 0.35 + 0.4 * depth) * (1.0 - depth * 0.35) + caus * 0.25;
        vec3 c = mix(base, wet, below) + (bub * below + meniscus) * 0.8;
        return liveOut(c, below + meniscus);
    }
    vec3 col = mix(tint * 1.3, tint * 0.5, depth) + caus * 0.35 + bub;
    float a = below * (0.3 + 0.3 * depth) + bub * below * 0.6 + meniscus * 0.8;
    return paint(col + meniscus, a);
}

// A torch beam in the dark; on a phone the spot wanders by itself.
vec4 lightsout() {
    vec2 uv = vUv, aspect = uSize / uSize.y;
    float dark = 0.93 * sat(0.35 + uTime / 6.0);
    vec2 c = uCursor / uSize;
    float d = length((uv - c) * aspect);
    float flick = 0.97 + 0.03 * vnoise(vec2(uTime * 14.0, 4.0));
    float beam = smoothstep(0.1 * flick, 0.27, d);
    float grain = hash(uv * uSize + fract(uTime * 7.1) * 50.0) * 0.05;
    return paint(vec3(0.0, 0.0, 0.02), beam * dark + grain * beam);
}

vec4 glitch() {
    vec2 uv = vUv, px = uv * uSize;
    float t = uTime;
    float tick = floor(t * 14.0);
    float burst = smoothstep(0.55, 0.75, vnoise(vec2(t * 2.2, 3.0)));
    float bandH = 8.0 + 60.0 * hash(vec2(tick, 1.0));
    float row = floor(px.y / bandH);
    float tear = step(1.0 - 0.35 * burst, hash(vec2(row, tick)));
    float shift = (hash(vec2(row, tick + 5.0)) - 0.5) * 0.15 * tear;
    vec2 blk = floor(px / vec2(64, 24));
    float block = step(1.0 - 0.06 * burst, hash(blk + tick * 1.3));
    float split = (0.002 + 0.01 * burst) * (1.0 + 3.0 * tear);
    float scan = 0.04 * sin(px.y * 2.0 + t * 30.0);
    if (uLive > 0.5) {
        vec2 g = uv + vec2(shift, 0);
        if (block > 0.5) g += (hash2(blk + tick) - 0.5) * 0.05;
        vec3 base = vec3(scr(g + vec2(split, 0)).r, scr(g).g, scr(g - vec2(split, 0)).b);
        if (block > 0.5 && hash(blk + 9.0) > 0.6) base = 1.0 - base;
        base = floor(base * (8.0 - 5.0 * block)) / (8.0 - 5.0 * block) + scan;
        return liveOut(base, sat(tear + block + burst * 0.4 + 0.08));
    }
    float ch = floor(hash(vec2(row, tick + 3.0)) * 3.0);
    vec3 col = ch < 1.0 ? vec3(1, 0.1, 0.3) : ch < 2.0 ? vec3(0.1, 1, 0.8) : vec3(0.3, 0.4, 1);
    float xs = hash(vec2(row, tick + 1.0)), xw = 0.1 + 0.5 * hash(vec2(row, tick + 2.0));
    float slice = tear * step(xs, uv.x) * step(uv.x, xs + xw);
    return paint(mix(col, vec3(1), block * 0.5), (slice * 0.5 + block * 0.6 + abs(scan)) * uStrength);
}

void main() {
    vec4 fx = EFFECT();
    // With a backdrop, this view is the whole picture: put the effect over it.
    // Over other apps, dim them first so the effect also shows on white screens.
    vec4 under = uLive > 0.5 ? vec4(scr(vUv), 1.0) : vec4(0.0, 0.0, 0.0, 0.75 * uFade);
    fragColor = fx + under * (1.0 - fx.a);
}
