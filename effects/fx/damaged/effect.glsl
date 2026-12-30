uniform int   p_ending; // @label("Ending") @options("Shatter", "Heal") @default(1)
uniform float p_cracks; // @label("Cracks") @range(0.4, 1.6) @default(1.0)
uniform float p_red;    // @label("Red glow") @range(0.0, 1.5) @default(1.0)
uniform float p_hits;   // @label("Hits") @range(0.0, 1.5) @default(1.0)
uniform float p_chips;  // @label("Flying glass") @range(0.0, 1.0) @default(0.7)

// Noise with straight pieces and sharp corners, the way glass breaks. -0.5 to 0.5.
float damaged_zig(float x, float seed) {
    float i = floor(x);
    return mix(hash(vec2(i, seed)), hash(vec2(i + 1.0, seed)), x - i) - 0.5;
}

// The glass around one impact. d: from the impact, reach: how far the cracks have run, px: one pixel,
// gone: 0 to 1 as the damage goes away again, one crack at a time.
// Gives x: bright edge, y: dark gap, z: a random number for the piece of glass, w: how broken it is here.
vec4 damaged_glass(vec2 d, float seed, float reach, float px, float gone) {
    float r = length(d);
    if (r > reach) return vec4(0.0, 0.0, 0.5, 0.0);
    float n = 15.0, turn = 6.28318 / n;
    float a = (atan(d.y, d.x) / 6.28318 + 0.5) * n;
    float lo = -9.0, hi = 99.0, piece = 0.0, line = 0.0, gap = 0.0;
    for (int j = 0; j < 4; j++) {
        float i = floor(a) + float(j) - 1.0, w = mod(i, n);
        float at = i + 0.6 * (hash(vec2(w, seed)) - 0.5) + 0.42 * damaged_zig(r * 16.0 + w * 5.0, seed + w)
                 + 0.12 * damaged_zig(r * 55.0 + w * 9.0, seed + w + 30.0);
        if (at <= a && at > lo) { lo = at; piece = w; }
        if (at > a && at < hi) hi = at;
        // Some cracks run far, others stop early or start further out.
        float far = reach * (0.35 + 0.65 * sq(hash(vec2(w, seed + 3.0))));
        float from = hash(vec2(w, seed + 6.0)) > 0.6 ? 0.09 : 0.0;
        float on = step(r, far) * step(from, r) * smoothstep(0.0, 0.12, 0.12 + 0.88 * hash(vec2(w, seed + 33.0)) - gone);
        float thin = 1.0 - r / far;
        float wide = px * (0.35 + 2.0 * thin * thin);
        float off = (a - at) * turn * r;
        float glint = 0.45 + 0.55 * vnoise(vec2(r * 30.0, w + seed));
        line = max(line, on * smoothstep(wide + px, wide, abs(off)) * glint * (0.35 + 0.65 * thin));
        gap = max(gap, on * smoothstep(wide * 2.0 + px, wide, abs(off - wide * 1.6)) * (0.3 + 0.7 * thin));
    }
    // Straight cracks from one long crack to the next, closer together near the impact.
    float mid = (lo + hi) * 0.5, half_ = (hi - lo) * 0.5 * turn;
    float slant = 0.5 * (hash(vec2(piece, seed + 12.0)) - 0.5);
    float rr = r * cos((a - mid) * turn) / max(cos(half_), 0.3) * (1.0 + slant * (a - mid) * 0.7);
    float shift = hash(vec2(piece, seed + 15.0));
    float k = log(max(rr, 0.004) / 0.018) / 0.5 + shift;
    float ring = floor(k + 0.5);
    float at2 = 0.018 * exp((ring - shift) * 0.5);
    float have = step(0.25 + 2.1 * r / reach, hash(vec2(piece + ring * 17.0, seed + 18.0)) * 1.3);
    have *= smoothstep(0.0, 0.12, 0.12 + 0.88 * hash(vec2(piece + ring * 5.0, seed + 35.0)) - gone);
    float w2 = px * (0.3 + 1.1 * (1.0 - r / reach));
    line = max(line, have * smoothstep(w2 + px, w2, abs(rr - at2)) * (0.35 + 0.5 * hash(vec2(piece, ring))));
    gap = max(gap, have * smoothstep(w2 * 2.0 + px, w2, abs(rr - at2 - w2 * 1.5)) * 0.6);
    // Ground glass where it was hit, with a small dark hole.
    float grit = hash(floor(d / (px * 2.0)) + seed);
    float crush = smoothstep(0.05, 0.008, r + 0.018 * damaged_zig(a * 1.6, seed + 40.0));
    crush *= 1.0 - gone;
    line = max(line, crush * (0.25 + 0.75 * grit * grit));
    float hole = smoothstep(0.013, 0.008, r + 0.02 * gone + 0.008 * damaged_zig(a * 1.3, seed + 44.0));
    line *= 1.0 - hole;
    gap = max(gap, hole);
    float broken = sq(1.0 - r / reach) * (1.0 - gone);
    return vec4(line, gap, hash(vec2(piece + floor(k) * 23.0, seed + 21.0)), broken);
}

// Where hit number n lands: all over the screen, never twice near the same place, and clear of the alarm's text.
vec2 damaged_place(float n, float asp) {
    float m = mod(n, 157.0);
    vec2 at = vec2(fract(0.62 + m * 0.7549 + 0.2 * hash(vec2(m, 1.0))), fract(0.10 + m * 0.6180 + 0.12 * hash(vec2(m, 2.0))));
    if (at.y > 0.25 && at.y < 0.48) at.x = at.x < 0.5 ? 0.02 + 0.2 * at.x : 0.88 + 0.2 * (at.x - 0.5);
    return vec2((0.05 + 0.9 * at.x) * asp, 0.04 + 0.92 * at.y);
}

// The corners of the falling pieces, and how far q is inside one of their sides.
vec2 damaged_corner(vec2 c, float seed) { return c + 0.72 * (hash2(c + mod(seed, 41.0) * 3.0) - 0.5); }
float damaged_side(vec2 q, vec2 a, vec2 b) {
    vec2 ab = b - a, aq = q - a;
    return (ab.x * aq.y - ab.y * aq.x) / length(ab);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float asp = iResolution.x / iResolution.y, px = 1.0 / iResolution.y;
    px = max(px, 0.0006);
    float t = iTime + 0.35, gapTime = 1.5;
    bool shatter = p_ending == 0;

    // A hit lands every 1.5 seconds, each time somewhere else. Shatter: after four hits a fifth one brings all
    // the glass down, and a clean screen starts again. Heal: the oldest damage goes away crack by crack.
    float round_ = shatter ? floor(t / 8.4) : 0.0, now = t - round_ * 8.4;
    float beat = shatter ? min(floor(now / gapTime), 4.0) : floor(now / gapTime), since = now - beat * gapTime;
    float number = round_ * 5.0 + beat;
    float big = shatter && beat > 3.5 ? 1.0 : 0.0;
    float hit = exp(-since * 5.0) * min(p_hits, 1.5) * (1.0 + 0.8 * big);
    float heart = pow(0.5 - 0.5 * cos(iTime * 6.9), 3.0);
    vec2 jolt = vec2(sin(since * 71.0), cos(since * 59.0)) * 0.006 * hit;
    vec2 p = (uv + jolt) * vec2(asp, 1.0), p0 = p;

    // The glass coming down: find the piece that is over this pixel now, and where on the screen it came from.
    float line = 0.0, gap = 0.0, shine = 0.0, flash = 0.0, glass = 1.0, drop_ = 0.0;
    if (big > 0.5) {
        float size = 0.105;
        vec2 g = p / size, home = floor(g), came = g;
        vec2 blow = damaged_place(number, asp) / size;
        float seen = -1.0, rim = 9.0;
        for (int i = 0; i < 15; i++) {
            float fi = float(i);
            vec2 c = home + vec2(mod(fi, 3.0) - 1.0, floor(fi / 3.0) - 3.0);
            for (int j = 0; j < 2; j++) {
                float h = hash(c + vec2(float(j) * 37.0, round_));
                vec2 mid = c + (j == 0 ? 0.36 : 0.64);
                float go = (since - 0.10 - 0.05 * length(mid - blow) - 0.40 * h) / 1.05;
                if (go > 1.0 || go <= seen) continue;
                float k = max(go, 0.0), turn = (h - 0.5) * 5.0 * k * k, shrink = 1.0 - 0.45 * k;
                vec2 q = g - mid - vec2((h - 0.5) * 0.9 * k, 3.1 * k * k);
                if (dot(q, q) > 1.9) continue;                 // it is nowhere near this pixel
                vec2 a = damaged_corner(c, round_), b = damaged_corner(c + vec2(1.0, 0.0), round_);
                vec2 d = damaged_corner(c + vec2(0.0, 1.0), round_), e = damaged_corner(c + vec2(1.0, 1.0), round_);
                vec2 u = j == 0 ? a : e, v = j == 0 ? b : d, w = j == 0 ? d : b;
                q = vec2(q.x * cos(turn) + q.y * sin(turn), q.y * cos(turn) - q.x * sin(turn));
                q = q / vec2(shrink * max(abs(cos(k * (1.5 + 3.0 * h))), 0.4), shrink) + mid;
                float side = min(min(damaged_side(q, u, v), damaged_side(q, v, w)), damaged_side(q, w, u));
                if (side < 0.0) continue;
                seen = go; rim = side; came = q; drop_ = k;
            }
        }
        if (seen < -0.99) glass = 0.0;
        else glass = smoothstep(1.0, 0.75, drop_);
        p = came * size;
        float struck = smoothstep(0.0, 0.08, since - 0.035 * length(g - blow));
        line = smoothstep(0.022, 0.006, rim) * (0.10 + 0.25 * hash(floor(came * 3.0)) + 0.6 * smoothstep(0.0, 0.05, drop_)) * struck * step(-0.99, seen);
        shine = struck * 0.9 * sq(hash(floor(came) + 3.0)) * step(0.001, drop_);
    }

    vec2 bend = vec2(0.0);
    vec3 chips = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        float n = shatter ? round_ * 5.0 + float(i) : beat - float(i);
        float last = shatter ? now - float(i) * gapTime : since + float(i) * gapTime;
        if (n < 0.0 || last < 0.0) continue;
        vec2 at = damaged_place(n, asp);
        float gone = shatter ? 0.0 : smoothstep(3.4, 5.9, last);
        if (gone > 0.999) continue;
        float seed = mod(n, 157.0) * 7.0 + 11.0;
        float reach = (0.26 + 0.22 * hash(vec2(seed, 2.0))) * p_cracks * (1.0 - exp(-last * 16.0));
        vec2 d = p - at;
        vec4 g = damaged_glass(d, seed, max(reach, 0.001), px, gone);
        line = max(line, g.x * (0.8 + 1.2 * exp(-last * 4.0)));
        gap = max(gap, g.y);
        // Each piece sits at its own angle: it moves the picture and catches the light differently.
        vec2 lean = vec2(g.z - 0.5, fract(g.z * 7.3) - 0.5);
        bend += lean * 0.07 * g.w;
        shine += g.w * sq(sat(0.5 + dot(lean, vec2(sin(iTime * 0.7 + seed), cos(iTime * 0.5))) * 1.6)) * step(0.001, g.w);
        flash += exp(-last * 7.0) * exp(-dot(d, d) * 26.0) * p_hits;
        if (last < 1.4) {
            for (int c = 0; c < 9; c++) {
                float fc = float(c) + mod(n, 157.0) * 9.0;
                vec2 h = hash2(vec2(fc, 5.0)), v = vec2(cos(h.x * 6.283), sin(h.x * 6.283) - 0.35) * (0.12 + 0.4 * h.y);
                vec2 q = p0 - at - v * last - vec2(0.0, 0.75 * last * last);
                float ang = fc + last * (6.0 + 12.0 * h.y), size = 0.008 + 0.016 * h.x * h.y;
                q = vec2(q.x * cos(ang) - q.y * sin(ang), (q.x * sin(ang) + q.y * cos(ang)) / (0.25 + 0.75 * abs(cos(ang * 1.7))));
                float tri = max(abs(q.x) * 0.87 + q.y * 0.5, -q.y) - size * 0.5;
                float face = 0.35 + 0.65 * abs(sin(ang * 1.3));
                chips.x = max(chips.x, smoothstep(px, 0.0, tri) * face * smoothstep(1.4, 0.9, last));
            }
        }
    }
    chips.x *= step(0.01, p_chips) * p_chips;

    // Red closes in from the edges with the heartbeat, uneven like a bruise.
    float rough = fbm(uv * vec2(3.0, 5.0) + vec2(0.0, iTime * 0.12));
    float e = edge(uv) + (rough - 0.5) * 0.45;
    float vig = smoothstep(0.55, 1.2, e + 0.1 * heart + 0.12 * hit);
    float red = sat(vig * (0.6 + 0.35 * heart) * p_red);
    vec3 blood = mix(vec3(0.30, 0.0, 0.01), vec3(0.95, 0.05, 0.03), sat(vig * 0.8 + 0.3 * heart));

    vec3 edgeLit = mix(vec3(0.92, 0.97, 1.0), vec3(1.0, 0.55, 0.5), red * 0.6);
    float bright = sat(line) + chips.x;
    shine = sat(shine) * 0.32 * glass;
    gap *= glass;
    bright = sat(line) * glass + chips.x;
    vec2 boom = p0 - damaged_place(number, asp);
    flash = sat(flash * glass + big * exp(-since * 6.0) * exp(-dot(boom, boom) * 5.0) * 1.4 * p_hits);
    if (uLive > 0.5) {
        vec2 from = big > 0.5 && glass > 0.0 ? p / vec2(asp, 1.0) : uv + jolt;
        vec3 c = scr(from + bend);
        if (big > 0.5) {
            // Behind the glass it is dark at first, and the picture comes back as the last pieces fall.
            vec3 behind = scr(uv) * mix(0.10, 1.0, smoothstep(0.9, 2.2, since));
            c = mix(behind, c * (1.0 + 0.25 * drop_), glass);
        }
        c = mix(c, blurScr(uv, 12.0), 0.35 * vig + 0.3 * sat(hit));
        c *= 1.0 - 0.25 * vig;
        c = c * (1.0 - 0.35 * shine) + vec3(0.62, 0.74, 0.82) * shine * 0.55;
        c = mix(c, blood, red * 0.85 * uStrength);
        c = mix(c, vec3(0.01, 0.01, 0.015), gap * 0.85);
        c = mix(c, edgeLit, sat(bright));
        c += vec3(1.0, 0.85, 0.75) * flash * 0.55;
        fragColor = vec4(sat(c), 1.0);
        return;
    }
    // Over other apps: lay the red, the dull glass, the dark gaps and the bright edges on top of each other.
    float a = red * 0.85;
    vec3 col = blood;
    float g2 = shine * 0.45;
    col = mix(col, vec3(0.75, 0.86, 0.95), g2 / max(a + g2 * (1.0 - a), 0.001));
    a = a + g2 * (1.0 - a);
    col = mix(col, vec3(0.01, 0.01, 0.015), gap * 0.8);
    a = max(a, gap * 0.8);
    float b2 = sat(bright + flash * 0.6);
    col = mix(col, edgeLit, b2);
    a = max(a, b2);
    fragColor = vec4(col, sat(a) * uStrength);
}
