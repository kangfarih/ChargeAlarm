uniform float p_lanterns; // @label("Lanterns") @range(0.3, 2.0) @default(1.0)
uniform float p_size;     // @label("Lantern size") @range(0.7, 1.2) @default(1.0)
uniform float p_swarm;    // @label("Gather in streams") @range(0.0, 1.0) @default(0.75)
uniform float p_wind;     // @label("Wind") @range(0.0, 2.0) @default(1.0)
uniform float p_warmth;   // @label("Warmth") @range(0.0, 2.0) @default(1.0)
uniform bool  p_lake;     // @label("Lake") @default(true)
uniform vec3  p_night;    // @label("Night colour") @color @default(0.10, 0.17, 0.34)
// @detail("Low", "Medium", "High") @default(2)

// ---- Lantern festival: paper sky lanterns let go over a lake at night, each at its own distance. ----
// Lengths are in parts of the shorter side of the screen, and y goes down.

// Paper lit from behind: deep red where little light comes through, nearly white by the flame.
vec3 lanternfestival_paper(float light) {
    vec3 c = mix(vec3(0.44, 0.085, 0.012), vec3(1.0, 0.41, 0.075), sat(light * 1.45));
    c = mix(c, vec3(1.0, 0.70, 0.29), smoothstep(0.55, 1.0, light));
    return mix(c, vec3(1.0, 0.93, 0.70), smoothstep(1.0, 1.55, light));
}

// One lantern. q is the place seen from its middle, where 1 is half its height. under: how far we look up into it.
// The light is in rgb, already multiplied by how solid it is, which is in a.
vec4 lanternfestival_lantern(vec2 q, float seed, float t, float soft, float under) {
    float up = sat((-0.30 - q.y) / 0.70);
    float wide = q.y < -0.30 ? 0.66 * pow(max(1.0 - pow(up, 2.5), 0.0), 0.5) : mix(0.66, 0.50, sq(sat((q.y + 0.30) / 1.15)));
    float lip = 0.50 * under, across = sat(1.0 - sq(q.x / 0.50));
    float foot = 0.86 + lip * sqrt(across);
    float body = smoothstep(soft, -soft, abs(q.x) - wide) * smoothstep(soft, -soft, q.y - foot) * smoothstep(-1.0 - soft, -1.0 + soft, q.y);
    float flick = 0.88 + 0.16 * vnoise(vec2(t * 4.0 + seed * 9.0, seed * 7.0)) + 0.04 * sin(t * 15.0 + seed * 40.0);
    // The flame sits just over the opening. The sides are paper seen edge on, so less light comes through.
    float side = sat(abs(q.x) / max(wide, 0.05));
    vec2 f = (q - vec2(0.0, 0.62)) * vec2(1.75, 1.0);
    float light = (0.30 + 0.95 * exp(-dot(f, f) * 0.95) + 0.35 * exp(-dot(f, f) * 5.0)) * (1.0 - 0.42 * side * side * side);
    // Creases run down the thin paper, and it turns slowly.
    float turn = asin(clamp(q.x / max(wide, 0.05), -0.98, 0.98)) + 0.22 * t * (seed - 0.5) + seed * 20.0;
    float fine = 1.0 - smoothstep(0.05, 0.22, soft);
    float crease = vnoise(vec2(turn * 4.2, q.y * 1.3 + seed * 30.0)) - 0.5, small = vnoise(vec2(turn * 11.0, q.y * 4.5 + seed * 11.0)) - 0.5;
    light *= 1.0 + fine * (0.20 * crease + 0.13 * small);
    // The paper is glued in four sheets, with a darker seam between them.
    float seam = abs(fract(turn / 1.5708) - 0.5);
    light *= 1.0 - 0.22 * fine * smoothstep(0.035, 0.0, seam);
    vec3 col = lanternfestival_paper(light * flick) * (0.55 + 0.52 * sat(light));
    // The opening: the lit far wall inside, the flame on its wire, and the bamboo ring.
    vec2 r = (q - vec2(0.0, 0.86)) / vec2(0.50, max(lip, 0.03));
    float hole = length(r), ring = soft * 2.5 / max(under * 2.0, 0.35);
    float open = smoothstep(1.0 + ring, 1.0 - ring, hole) * smoothstep(0.02, 0.12, under);
    vec3 inside = mix(vec3(1.0, 0.46, 0.10), vec3(1.0, 0.80, 0.42), sat(0.75 - 0.6 * r.y)) * 0.95;
    vec2 w = vec2(q.x * 7.0, (q.y - 0.86 + 0.10 * (1.0 - under)) * 6.0);
    inside += vec3(1.0, 0.85, 0.55) * exp(-dot(w, w)) * 1.2;
    inside *= 1.0 - 0.45 * fine * smoothstep(0.09, 0.0, min(abs(r.x), abs(r.y))) * smoothstep(0.15, 0.4, hole);
    col = mix(col, inside * flick, open);
    col *= 1.0 - 0.62 * fine * smoothstep(0.10 + ring, 0.0, abs(hole - 1.0)) * smoothstep(0.55, 0.80, q.y);
    float a = max(body, open);
    return vec4(col * a, a);
}

// The wind bends the stream a little.
float lanternfestival_bend(float high, float t) {
    return 0.028 * p_wind * sin(high * 2.6 - 0.22 * t);
}

// All lanterns at one distance. They keep that distance, so their size never changes: they come in from the left and
// drift to the top right, and the closer they are, the faster they go. cell: the room each one has. at: y up from the
// far shore.
vec4 lanternfestival_layer(vec2 at_, float t, float cell, float id, float amount, float soft) {
    const float RISE = 0.40;                                                       // up, for each step to the right
    float high = at_.y, bend = lanternfestival_bend(max(high, 0.0), t), tall = 1.75;
    float side_ = at_.x - bend, lane = high - RISE * side_;                        // the height at which it came in
    float x = side_ / cell - 0.27 * t + 50.0 + hash(vec2(id, 7.0)), col = floor(x);
    float lift = hash(vec2(col, id)), y = -lane / (cell * tall) + lift, row = floor(y);     // down
    vec2 k = hash2(vec2(col + id * 3.0, row + 90.0)), m = hash2(vec2(col + 90.0, row + 70.0 + id * 5.0));
    // None comes in low, and a big one is always high. So none ever starts behind the land.
    float came = (lift - row - 0.5) * tall * cell;
    if (came < 0.06 + 0.80 * cell) return vec4(0.0);
    // Groups that fly together, with dark sky between them.
    float group = vnoise(vec2(col * cell * 2.6 + id * 3.7, came * 2.4 + id));
    float want = amount * mix(1.0, 0.15 + 1.75 * smoothstep(0.32, 0.66, group), p_swarm);
    if (cell > 0.2 && came > 0.12 && came < 0.98) want *= cell > 0.3 ? 0.10 : 0.60;        // hardly a giant over the words
    if (k.x > want) return vec4(0.0);
    vec2 f = vec2(fract(x) - 0.5, (fract(y) - 0.5) * tall);
    float size = (0.235 + 0.065 * m.x) * p_size, own = m.y * 6.2831853;
    vec2 at = vec2((k.y - 0.5) * 0.24 + 0.04 * p_wind * sin(t * 0.45 + own), (m.y - 0.5) * 0.45 + 0.02 * sin(t * 0.7 + own));
    vec2 q = f - at;
    q.y -= RISE * q.x;                                                             // the lane slopes, a lantern hangs straight
    float mid = high + q.y * cell;                                                 // how high its middle is
    q.x += (bend - lanternfestival_bend(max(mid, 0.0), t)) / cell;                 // the stream bends, a lantern does not
    float lean = 0.07 * p_wind * cos(t * 0.45 + own) + 0.03 * sin(own * 3.0);
    q = vec2(q.x * cos(lean) - q.y * sin(lean), q.x * sin(lean) + q.y * cos(lean)) / size;
    // The higher it hangs, the more we look up into it.
    float under = 0.06 + 0.62 * smoothstep(0.10, 2.0, mid);
    vec4 one = vec4(0.0);
    if (abs(q.x) < 1.1 && abs(q.y) < 1.6) one = lanternfestival_lantern(q, m.x, t, clamp(soft / (cell * size), 0.014, 0.34), under);
    float room = smoothstep(0.5, 0.22, abs(f.x)) * smoothstep(0.5 * tall, 0.5 * tall - 0.35, abs(f.y));
    vec2 g = q - vec2(0.0, 0.35);
    one.rgb += (1.0 - one.a) * room * vec3(1.0, 0.34, 0.07) * (0.30 * exp(-length(g) * 1.5) + 0.22 * exp(-dot(g, g) * 1.4));
    return one;
}

// The ones so far away that they are only sparks. They drift the same way.
vec3 lanternfestival_sparks(vec2 at, float high, float t) {
    vec2 g = vec2(at.x * 30.0 - 0.13 * t, -high * 24.0 + 0.07 * t), id = floor(g), k = hash2(id + 211.0);
    if (hash(id + 305.0) > 0.42 * p_lanterns) return vec3(0.0);
    vec2 d = fract(g) - 0.25 - 0.5 * k;
    float off = high - 0.16 - 0.72 * at.x, near_ = mix(0.45, exp(-off * off * 7.0), p_swarm);
    return vec3(1.0, 0.50, 0.15) * (0.55 + 0.6 * k.y) * exp(-dot(d, d) * (60.0 + 110.0 * k.x)) * (0.8 + 0.2 * sin(t * 3.0 + k.x * 60.0))
        * near_ * smoothstep(0.05, 0.22, high);
}

// A temple tower, d from its middle and h over the ground, 1 high: steps, a bell, a ringed spire. Half its width.
float lanternfestival_tower(float h) {
    if (h > 1.0) return -1.0;
    if (h < 0.26) return 0.36 - 0.055 * floor(h / 0.065);
    if (h < 0.50) return 0.165 * pow(max(1.0 - sq((h - 0.26) / 0.30), 0.0), 0.55);
    if (h < 0.55) return 0.075;
    float up = (h - 0.55) / 0.45;
    return 0.052 * pow(1.0 - up, 1.25) * (1.0 + 0.16 * sin(up * 62.0) * (1.0 - up)) + 0.004;
}

// A temple hall seen from the front, 1 high: three steep roofs over one another, with curved edges and a pointed tip.
float lanternfestival_hall(float h) {
    if (h > 1.0) return -1.0;
    if (h < 0.24) return 0.50;
    float low = h < 0.52 ? 0.72 * pow(1.0 - (h - 0.24) / 0.62, 1.5) : -1.0;
    float mid = h > 0.34 && h < 0.70 ? 0.52 * pow(1.0 - (h - 0.34) / 0.56, 1.4) : -1.0;
    float top = h > 0.46 ? 0.40 * pow(max(1.0 - (h - 0.46) / 0.46, 0.0), 1.35) + 0.010 : -1.0;
    return max(low, max(mid, top));
}

// A palm: a thin bent trunk and leaves that hang from its top. p from its foot, 1 high. How far inside, under 0 is in.
float lanternfestival_palm(vec2 p, float seed) {
    float bend = (seed - 0.5) * 0.36;
    float trunk = p.y < 0.86 && p.y > -0.1 ? abs(p.x - bend * p.y * p.y) - 0.022 : 1.0;
    vec2 c = p - vec2(bend * 0.74, 0.86);
    float r = length(c), a = atan(c.x, c.y + 1.5 * r * r);
    float leaf = 1.0;
    if (r < 0.46 && abs(a) < 2.5) leaf = abs(fract(a * 1.75 + seed) - 0.5) / 1.75 * r - 0.034 * (1.0 - r / 0.46) - 0.004;
    return min(trunk, min(leaf, r - 0.045));
}

// The far shore, p.x along it and p.y over the water: how much of it is land here.
float lanternfestival_shore(vec2 p, float px) {
    // Trees: round crowns side by side, in two sizes, on a low bank.
    float bank = 0.013 + 0.010 * vnoise(vec2(p.x * 7.0, 4.0));
    float big = p.x * 26.0, small = p.x * 61.0;
    vec2 k = hash2(vec2(floor(big), 3.0)), m = hash2(vec2(floor(small), 8.0));
    float crown = bank + (0.010 + 0.016 * k.x) * sqrt(max(1.0 - sq((fract(big) - 0.5) * 2.0), 0.0)) * step(0.25, k.y);
    crown = max(crown, bank + (0.005 + 0.009 * m.x) * sqrt(max(1.0 - sq((fract(small) - 0.5) * 2.0), 0.0)));
    crown += 0.0025 * (vnoise(p * 260.0) - 0.5);
    float in_ = p.y - crown;                                                       // under 0 is land
    // The temple, on the left: a tall tower, a small one, and the hall between them.
    in_ = min(in_, abs(p.x - 0.215) - 0.205 * lanternfestival_tower((p.y - 0.012) / 0.205));
    in_ = min(in_, abs(p.x - 0.080) - 0.115 * lanternfestival_tower((p.y - 0.012) / 0.115));
    in_ = min(in_, abs(p.x - 0.370) - 0.102 * lanternfestival_hall((p.y - 0.012) / 0.102));
    // Small houses on the right, under wide roofs.
    float at = p.x * 11.0, id = floor(at), own = hash(vec2(id, 21.0));
    if (id >= 5.0 && id < 11.0 && own > 0.25) {
        float x = abs(fract(at) - 0.5) / 11.0, h = 0.034 + 0.014 * own;
        float roof = p.y > h - 0.016 ? 0.034 * (h + 0.006 - p.y) / 0.022 : 0.021;
        in_ = min(in_, max(x - roof, p.y - h));
    }
    // Palms, some alone and some in pairs.
    for (int i = 0; i < 6; i++) {
        float fi = float(i), one = hash(vec2(fi, 31.0));
        float x = i == 0 ? 0.015 : i == 1 ? 0.145 : i == 2 ? 0.475 : i == 3 ? 0.515 : i == 4 ? 0.735 : 0.940;
        float tall = 0.085 + 0.035 * one;
        in_ = min(in_, tall * lanternfestival_palm((p - vec2(x, 0.010)) / tall, one));
    }
    return smoothstep(px, -px, in_);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float fit = min(iResolution.x, iResolution.y), t = iTime + 40.0, px = 1.2 / fit;
    vec2 s0 = vec2(fragCoord.x, iResolution.y - fragCoord.y) / fit;
    s0.x += 0.5 - 0.5 * iResolution.x / fit;           // 0.5 is the middle, on a wide screen too
    float tall = iResolution.y / fit, shore = p_lake ? tall * 0.80 : tall * 0.97, below = tall - shore;
    float deep = max(s0.y - shore, 0.0), wet = p_lake && s0.y > shore ? 1.0 : 0.0;
    // Ripples: fine and flat far away, longer close by.
    vec2 rip = vec2(0.0);
    if (wet > 0.5) {
        float z = 0.10 / (deep + 0.012), wx = (s0.x - 0.5) * z;
        float a = vnoise(vec2(wx * 9.0 + 0.4 * t, z * 34.0 + 0.9 * t)) - 0.5, b = vnoise(vec2(wx * 26.0 - 0.5 * t, z * 80.0 - 1.4 * t)) - 0.5;
        float c = vnoise(vec2(s0.x * 9.0, s0.y * 130.0 - 1.2 * t)) - 0.5;
        rip = vec2(0.030 * a + 0.012 * b, 0.10 * a + 0.045 * b + 0.04 * c) * (0.20 + 1.15 * deep);
    }
    vec2 p = wet > 0.5 ? vec2(s0.x + rip.x, 2.0 * shore - s0.y + rip.y) : s0;
    float high = max(shore - p.y, 0.0), warm_ = p_warmth;

    // The night, and the smoke over the shore lit by all those flames.
    vec3 col = p_night * mix(vec3(0.40, 0.46, 0.52), vec3(0.10, 0.11, 0.16), smoothstep(0.0, 1.35, high));
    float smoke = fbm(vec2(p.x * 1.7 + 0.015 * t, high * 3.4 - 0.02 * t));
    col += vec3(0.62, 0.22, 0.06) * warm_ * (0.60 * exp(-high * 6.0) + 0.24 * smoothstep(0.35, 0.85, smoke) * exp(-high * 1.9));
    // The stream lights the haze it rises through.
    float band = high - 0.42 - 0.60 * p.x;
    col += vec3(0.60, 0.24, 0.07) * warm_ * p_swarm * 0.17 * exp(-band * band * 7.0) * exp(-high * 0.55) * (0.55 + 0.9 * smoke);
    vec2 sky = p * 46.0, spot = floor(sky), nudge = hash2(spot + 3.0) * 0.6 - 0.3;
    float star = hash(spot);
    col += vec3(0.75, 0.84, 1.0) * step(0.955, star) * smoothstep(0.11, 0.0, length(fract(sky) - 0.5 - nudge)) * smoothstep(0.35, 1.3, high)
        * (0.25 + 0.75 * hash(spot + 9.0)) * (0.75 + 0.25 * sin(t * 2.0 + star * 900.0)) * (1.0 - wet);

    vec3 tone = mix(vec3(0.95, 0.80, 0.95), vec3(1.0, 0.97, 0.90), sat(warm_)) * (0.72 + 0.28 * warm_);
    vec3 dull = vec3(0.66, 0.60, 0.62);
    col += lanternfestival_sparks(p, high, t) * tone;

    // Mountains far behind, in two rows, paler the farther they are.
    float ridge = 0.120 + 0.105 * vnoise(vec2(p.x * 2.1 + 3.0, 1.0)) + 0.024 * vnoise(vec2(p.x * 9.0, 5.0)) + 0.006 * vnoise(vec2(p.x * 40.0, 6.0));
    float hill = 0.050 + 0.075 * vnoise(vec2(p.x * 3.0 + 9.0, 2.0)) + 0.014 * vnoise(vec2(p.x * 15.0, 7.0)) + 0.005 * vnoise(vec2(p.x * 70.0, 6.0));
    vec3 mist = p_night * 0.50 + vec3(0.46, 0.165, 0.055) * warm_;
    col = mix(col, mix(mist, p_night * 0.36 + vec3(0.085, 0.030, 0.022) * warm_, smoothstep(0.03, 0.20, high)), smoothstep(ridge + px, ridge - px, high) * 0.88);
    col = mix(col, mix(mist * 0.80, p_night * 0.21 + vec3(0.045, 0.017, 0.012) * warm_, smoothstep(0.015, 0.105, high)), smoothstep(hill + px, hill - px, high) * 0.94);

    // The far shore, with lamps along the water and light in the temple.
    if (high < 0.23) {
        float land = lanternfestival_shore(vec2(p.x, high), px);
        vec3 dark = p_night * 0.045 + vec3(0.012, 0.005, 0.003) * warm_;
        vec2 lit = (vec2(p.x, high) - vec2(0.215, 0.012)) * vec2(9.0, 30.0);
        dark += vec3(0.24, 0.092, 0.018) * warm_ * exp(-dot(lit, lit)) * (wet > 0.5 ? 1.0 : exp(-deep * 60.0));
        col = mix(col, dark, land);
        vec2 town = vec2(p.x * 34.0, high * 62.0), house = hash2(vec2(floor(town.x), 2.0));
        vec2 to = vec2(fract(town.x) - 0.25 - 0.5 * house.x, (town.y - 0.35 - 0.7 * house.y) * (wet > 0.5 ? 0.35 : 1.0));
        float lamp = step(0.30, hash(vec2(floor(town.x), 6.0))) * (0.35 + house.y);
        col += vec3(1.0, 0.52, 0.17) * lamp * (exp(-dot(to, to) * 42.0) + 0.16 * exp(-dot(to, to) * 6.0)) * (1.0 - 0.45 * wet);
    }
    if (wet > 0.5) col = col * dull + p_night * 0.05;

    // Seven distances, from the far ones to the few that pass close by.
    for (int i = 0; i < 7; i++) {
        if (DETAIL < 2 && i == 1) continue;
        if (DETAIL < 1 && i == 3) continue;
        float fi = float(i), cell = 0.046 * pow(1.5, fi);
        // Water close to us is lower on the screen, so a close lantern is mirrored lower too.
        vec2 at = wet > 0.5 ? vec2(s0.x + rip.x, (s0.y - shore) * 1.3 - rip.y - 0.25 * cell) : vec2(s0.x, shore - s0.y);
        if (at.y < 0.4 * cell) continue;
        float blur_ = px * (i == 6 ? 7.0 : i == 5 ? 1.8 : 1.0) + wet * (0.004 + 0.012 * deep);
        vec4 one = lanternfestival_layer(at, t, cell, fi * 11.0 + 3.0, (i < 2 ? 0.25 + 0.05 * fi : 0.54 - 0.03 * fi) * p_lanterns, blur_);
        one.rgb *= mix(0.60, 1.0, smoothstep(0.03, 0.14, cell));                    // the air takes some of the light
        if (wet > 0.5) one = vec4(one.rgb * vec3(1.0, 0.98, 0.94), one.a * 0.85);
        col = col * (1.0 - one.a) + one.rgb * tone;
    }

    col = col / (0.90 + 0.22 * max(col.r, max(col.g, col.b)));
    col *= 0.88 + 0.16 * uStrength;
    float shine = max(col.r, max(col.g, col.b));
    fragColor = vec4(sat(col), uLive > 0.5 ? 1.0 : sat(0.93 + 0.5 * shine));
}
