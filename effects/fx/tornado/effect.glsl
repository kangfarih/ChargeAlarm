uniform float p_fire;   // @label("Fire") @range(0.0, 1.5) @default(0.0)
uniform float p_wide;   // @label("Width") @range(0.6, 1.8) @default(1.0)
uniform float p_place;  // @label("Position") @range(-1.0, 1.0) @default(-0.6)
uniform float p_lean;   // @label("Lean") @range(-1.0, 1.0) @default(0.6)
uniform float p_spin;   // @label("Spin") @range(0.3, 2.0) @default(1.0)
uniform float p_day;    // @label("Daylight") @range(0.0, 1.0) @default(0.5)
uniform float p_flash;  // @label("Lightning") @range(0.0, 1.0) @default(0.5)
uniform float p_debris; // @label("Debris") @range(0.0, 1.0) @default(0.6)
// @detail("Low", "Medium", "High") @default(2)

// ---- Tornado: a leaning column of dust under a storm cloud, lit from the left. The dust has real depth: each ray ----
// ---- is followed into it, and every fold is shaded by what stands between it and the light.                      ----
// ---- Lengths: 1 is the width of a phone. Heights count from the horizon.                                         ----

// Smooth noise in space, 0 to 1.
float tornado_noise(vec3 p) {
    float layer = floor(p.z), f = p.z - layer;
    f = f * f * (3.0 - 2.0 * f);
    return mix(vnoise(p.xy + layer * vec2(37.3, 17.7)), vnoise(p.xy + (layer + 1.0) * vec2(37.3, 17.7)), f);
}

// The big shapes of the dust: swells, and round puffs with sharp creases between them. About -0.5 to 0.5.
vec2 tornado_puffs(vec3 p, float turn) {
    float c1 = cos(turn), s1 = sin(turn);
    vec3 q = vec3(p.x * c1 - p.z * s1, p.y, p.x * s1 + p.z * c1);
    float swell = tornado_noise(q * 1.25 + 3.0) - 0.5;
    float puff = abs(2.0 * tornado_noise(q * 2.7 + swell * 1.2) - 1.0);
    return vec2(1.05 * swell + 0.50 * (puff - 0.36), puff);
}

// Follows one ray through a round body of dust of radius 1. p.x is the distance from its middle, p.y runs up it, cap is
// how much narrower it is here, rough how torn, size how small
// its folds are. Gives the light (rgb, already weighed) and the cover (a).
vec4 tornado_dust(vec2 p, float cap, float rough, float size, float shake, float turn, vec3 lit, vec3 shade, float fire, int looks) {
    float reach = 1.0 - cap + 0.75 * rough;
    if (abs(p.x) >= reach) return vec4(0.0);
    float span = sqrt(reach * reach - p.x * p.x), z = -span + 0.09 * shake, cover = 0.0;
    vec3 sum = vec3(0.0), toLight = vec3(-0.74, 0.42, -0.52) * 0.30;
    for (int i = 0; i < 18; i++) {
        if (i >= looks || z > span || cover > 0.97) break;
        vec3 q = vec3(p.x, p.y, z);
        float whirl = turn + p.y * 0.45;
        vec2 big = tornado_puffs(q * size, whirl);
        float body = 1.0 - cap - length(q.xz) + rough * big.x;
        if (body < -0.20) { z += max(-body * 0.60, 0.08); continue; }
        // Close to it: the small folds.
        float c1 = cos(whirl), s1 = sin(whirl);
        vec3 w = vec3(q.x * c1 - q.z * s1, q.y, q.x * s1 + q.z * c1) * 6.1 * size + big.x * 2.2;
        float fold = abs(2.0 * tornado_noise(w) - 1.0);
        float grain = vnoise(w.xy * 2.3 + w.z * 1.7);
        float solid = body + rough * (0.34 * (fold - 0.36) + 0.26 * (grain - 0.5));
        float dense = sat(solid * 2.7 + 0.10);
        if (dense > 0.0) {
            // How much stands towards the light?
            vec3 l = q + toLight;
            float other = 1.0 - cap - length(l.xz) + rough * tornado_puffs(l * size, turn + l.y * 0.45).x;
            float open = sat(0.46 + 1.45 * (body - other));
            float crease = (0.62 + 0.38 * smoothstep(0.0, 0.5, big.y)) * (0.72 + 0.28 * smoothstep(0.0, 0.6, fold));
            vec3 tone = shade * (0.55 + 0.45 * crease) + lit * open * (0.35 + 0.65 * open) * crease * (0.80 + 0.4 * grain) * smoothstep(-0.55, 0.45, solid + 0.35);
            if (fire > 0.0) {
                // Fire burns inside, and shows through the creases.
                float hot = smoothstep(-0.10, 0.42, big.x + 0.35 * (grain - 0.5) - 0.25 * (fold - 0.4)) * (0.35 + 0.8 * grain);
                tone = tone * (1.0 - 0.5 * min(fire, 1.0)) + fire * (vec3(1.5, 0.36, 0.04) * hot + vec3(1.6, 1.0, 0.30) * hot * hot * hot);
            }
            float a = 1.0 - exp(-dense * 1.05);
            sum += (1.0 - cover) * a * tone;
            cover += (1.0 - cover) * a;
        }
        z += 0.10 + 0.05 * (1.0 - dense);
    }
    return vec4(sum, cover);
}

// A jagged line, about -0.5 to 0.5: the way of a bolt.
float tornado_zig(float at, float seed) {
    float c = floor(at);
    return mix(hash(vec2(c, seed)), hash(vec2(c + 1.0, seed)), at - c) - 0.5;
}

// Half the width of the column.
float tornado_girth(float h) {
    float open = smoothstep(0.62, 1.25, h);
    return 0.052 + 0.085 * h + 0.30 * open * open;
}

// How far the column stands to the side at one height.
float tornado_bend(float h, float lean, float t) {
    return lean * 0.26 * h * h * (1.6 - 0.5 * h) + (0.035 * sin(h * 3.6 - t * 0.35) + 0.016 * sin(h * 8.0 - t * 0.8)) * smoothstep(0.0, 0.4, h);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float unit = min(iResolution.x, iResolution.y * 0.56);
    float t = iTime, top = iResolution.y / unit, skyline = 0.27 * top;
    vec2 p = vec2((fragCoord.x - 0.5 * iResolution.x) / unit, fragCoord.y / unit);
    float h = p.y - skyline, k = 1.58 / (top - skyline);     // k: heights are the same share of any screen
    float up = h * k, foot = p_place * 0.4 + 0.03 * sin(t * 0.11);
    float day = 0.22 + 1.56 * p_day;

    // Lightning, somewhere in the cloud.
    float beat = floor(t * 0.55), after = fract(t * 0.55);
    float flash = step(1.0 - 0.75 * p_flash, hash(vec2(beat, 8.0))) * exp(-after * 7.0) * (0.55 + 0.45 * sin(after * 90.0)) * step(0.01, p_flash);
    float flashAt = -0.5 + 1.1 * hash(vec2(beat, 3.0));
    float glare = flash * exp(-sq((p.x - flashAt) * 2.0));

    vec3 col = vec3(0.0);
    float shake = hash(fragCoord + fract(t) * 37.0);
    float topAt = foot + tornado_bend(1.1, p_lean, t);
    vec3 lit = vec3(0.86, 0.79, 0.69) * day, shade = vec3(0.050, 0.060, 0.070) * (0.4 + 0.6 * day);

    if (h > -0.02) {
        // Front to back, so that nothing hidden is worked out. First the storm cloud, lowest around the column.
        vec3 cloud = vec3(0.0);
        float deck = 0.0;
        if (up > 0.55) {
            float wall = 0.36 * exp(-sq((p.x - topAt) / 0.42));
            vec2 m = vec2((p.x - topAt) * 1.5 - t * 0.035, up * 2.3);
            vec2 warp = vec2(fbm(m * 1.4 + t * 0.03), fbm(m * 1.4 + 7.0));
            float lump = fbm(m * 1.7 + 1.5 * warp);
            deck = smoothstep(0.0, 0.26, up - 1.30 + wall + 0.62 * (lump - 0.5) - 0.10 * (p.x - topAt));
            if (deck > 0.0) {
                float toLight = fbm(m * 1.7 + 1.5 * warp + vec2(-0.16, -0.13));
                float open = sat(0.30 + 2.6 * (lump - toLight));
                float rim = deck * (1.0 - deck) * 4.0 * smoothstep(0.35, -0.45, p.x - topAt);
                cloud = mix(vec3(0.034, 0.041, 0.047), vec3(0.30, 0.34, 0.37), open * (0.35 + 0.65 * lump)) * day;
                cloud += vec3(0.40, 0.46, 0.49) * rim * (0.3 + open) * day * 0.55;
                cloud += vec3(0.60, 0.68, 1.0) * glare * (0.25 + 1.5 * lump * lump);
                cloud += vec3(1.0, 0.36, 0.10) * p_fire * 0.10 * exp(-sq((p.x - topAt) / 0.35)) * (0.4 + open);
            }
        }
        // The column.
        vec4 body = vec4(0.0);
        if (deck < 0.98) {
            float girth = tornado_girth(max(up, 0.0)) * p_wide, mid = foot + tornado_bend(max(up, 0.0), p_lean, t);
            float climb = log(1.0 + max(up, 0.0) * 1.63) * 11.7;
            vec3 dusty = mix(vec3(1.0, 0.90, 0.76), vec3(0.62, 0.68, 0.72), smoothstep(0.1, 1.0, up));
            body = tornado_dust(vec2((p.x - mid) / girth, climb - t * 0.22), 0.0, 0.66, 1.0, shake, t * 1.5 * p_spin, lit * dusty * (1.0 - 0.45 * smoothstep(0.55, 1.15, up)), shade, p_fire * smoothstep(1.15, 0.5, up), 10 + 3 * DETAIL);
        }
        // The far sky: a pale gap on the left, deep blue rain on the right.
        if (max(deck, body.a) < 0.98) {
            float side = smoothstep(-0.55, 0.55, p.x - 0.25 * (up - 0.4));
            vec2 c = vec2(p.x * 0.9 + t * 0.012, up * 3.4);
            float veil = fbm(c * 1.5 + 0.6 * fbm(c * 3.0));
            vec3 pale = mix(vec3(0.78, 0.84, 0.83), vec3(0.24, 0.31, 0.36), smoothstep(0.0, 0.70, up + 0.45 * (veil - 0.5)));
            vec3 storm = mix(vec3(0.065, 0.11, 0.18), vec3(0.075, 0.10, 0.135), smoothstep(0.0, 0.8, up));
            col = mix(pale, storm, side) * (0.45 + 1.1 * veil) * day;
            col += vec3(0.55, 0.65, 0.95) * glare * 0.35;
            // A bolt, far off.
            if (flash > 0.02) {
                float way = flashAt + 0.35 + 0.26 * tornado_zig(up * 3.0, beat) + 0.09 * tornado_zig(up * 11.0, beat) + 0.028 * tornado_zig(up * 37.0, beat);
                float d = abs(p.x - way);
                col += vec3(0.75, 0.82, 1.0) * flash * (1.8 * smoothstep(0.0026, 0.0004, d) + 0.25 * exp(-d * 34.0));
            }
        }
        col = mix(col * (1.0 - body.a) + body.rgb, cloud, deck);
    }

    // Open land with a dirt road that runs to the foot of it.
    float soil = smoothstep(0.002, -0.002, h - 0.010 * vnoise(vec2(p.x * 3.0, 4.0)) * smoothstep(0.1, 0.5, abs(p.x - foot)));
    if (soil > 0.0) {
        float down = max(-h, 0.0) + 0.006, far = 0.10 / down;
        vec2 g = vec2((p.x - foot) * far * 9.0, far * 9.0);
        // Blades and stones, about as large as they look from here.
        vec2 near = vec2((p.x - foot) / down, 0.42 / down);
        float tuft = mix(vnoise(vec2(p.x * 210.0, down * 620.0)), 0.55 * vnoise(near * vec2(26.0, 70.0)) + 0.45 * vnoise(near * vec2(61.0, 150.0)), smoothstep(0.05, 0.22, down));
        float patches = fbm(g * vec2(0.35, 0.9) + 2.0);
        vec3 grass = mix(vec3(0.085, 0.105, 0.045), vec3(0.38, 0.37, 0.17), patches) * (0.45 + 0.9 * tuft);
        float across = (p.x - foot - 0.10 * down) / (0.008 + 0.36 * down);
        float verge = 0.20 * (vnoise(near * vec2(2.0, 9.0)) - 0.5);
        float road = smoothstep(1.06, 0.90, abs(across) + verge);
        float ruts = smoothstep(0.20, 0.0, abs(abs(across) - 0.42));
        float grit = fbm(near * vec2(9.0, 12.0)) * 0.6 + 0.4 * tuft;
        vec3 dirt = vec3(0.52, 0.45, 0.36) * (0.30 + 1.0 * grit) * (0.86 + 0.28 * ruts);
        grass *= 1.0 - 0.35 * smoothstep(0.22, 0.0, abs(abs(across) - 1.06));
        vec3 land = mix(grass, dirt, road) * day;
        // Brighter where the sky is open, darker under the storm, and paler far away.
        land *= mix(1.20, 0.55, smoothstep(-0.5, 0.5, p.x + 0.12 * (patches - 0.5))) * (0.62 + 0.38 * smoothstep(0.50, 0.0, down));
        land = mix(land, vec3(0.33, 0.33, 0.29) * day * 0.7, 0.55 * exp(-down * 26.0));
        land += vec3(1.0, 0.40, 0.12) * p_fire * 0.20 * exp(-down * 7.0) * exp(-sq((p.x - foot) * 2.2)) * (0.4 + tuft);
        land += vec3(0.5, 0.58, 0.8) * flash * 0.05;
        col = mix(col, land, soil);
    }

    // The dust it throws up: a torn cloud round its foot, and a low haze blown over the land.
    if (h < 0.36 && h > -0.06) {
        float size = 0.225 * (0.6 + 0.4 * p_wide);
        vec2 q = vec2((p.x - foot + 0.02) / size, max(h + 0.02, 0.0) / size);
        float cap = 0.78 * q.y * q.y + 0.10 * q.y;
        vec4 cloud = tornado_dust(vec2(q.x, q.y * 1.25 - t * 0.10), min(cap, 1.5), 0.95, 1.7, shake, t * 0.75 * p_spin, lit * vec3(1.0, 0.90, 0.76), shade * 1.5, p_fire * 0.8, 9 + 3 * DETAIL);
        cloud *= smoothstep(-0.045, 0.012, h);
        col = col * (1.0 - cloud.a) + cloud.rgb;
        float drift = fbm(vec2(p.x * 3.2 - t * 0.12, h * 16.0 + 1.5 * vnoise(vec2(p.x * 4.0 - t * 0.2, 2.0))));
        float low = smoothstep(0.035 + 0.075 * drift, 0.0, abs(h - 0.004)) * smoothstep(0.22, 0.62, drift) * (0.45 + 0.55 * exp(-sq((p.x - foot) * 1.6)));
        col = mix(col, vec3(0.52, 0.48, 0.42) * day * (0.55 + 0.7 * drift) + vec3(1.0, 0.4, 0.1) * p_fire * 0.22, 0.85 * low);
    }

    // Boards and branches carried round it.
    for (int i = 0; i < 12; i++) {
        if (h < -0.03 || up > 0.90) break;
        float n = float(i);
        float climb = fract((n + 0.5) / 12.0 + t * 0.020), lift = climb * 0.85;
        if (abs(up - lift) > 0.035 || hash(vec2(n, 2.0)) >= p_debris) continue;
        vec2 a = hash2(vec2(n, 5.0)), b = hash2(vec2(n, 9.0));
        float turn = t * (1.9 - 0.9 * climb) * p_spin * (0.7 + 0.5 * b.x) + a.y * 6.28;
        float wide = tornado_girth(lift) * p_wide * 1.15 + 0.03 + 0.20 * b.y * b.y;
        if (sin(turn) > 0.0 && abs(cos(turn)) * wide < tornado_girth(lift) * p_wide) continue;   // behind it
        vec2 l = vec2(p.x - foot - tornado_bend(lift, p_lean, t) - cos(turn) * wide, (up - lift - 0.02 * sin(turn)) / k);
        float tip = t * (2.0 + 3.0 * a.x) + n;
        l = vec2(l.x * cos(tip) - l.y * sin(tip), l.x * sin(tip) + l.y * cos(tip));
        float size = 0.0025 + 0.0050 * b.x * b.x;
        float bit = smoothstep(0.0016, 0.0, max(abs(l.x) - size, abs(l.y) - size * (0.15 + 0.3 * a.y))) * smoothstep(0.0, 0.08, climb) * smoothstep(1.0, 0.8, climb);
        col = mix(col, vec3(0.030, 0.028, 0.026) * (0.5 + day), 0.85 * bit);
    }

    col = 1.0 - exp(-col * (1.30 + 0.20 * uStrength));
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);
    col += (hash(fragCoord + fract(t) * 61.0) - 0.5) * 0.016;
    fragColor = vec4(sat(col), uLive > 0.5 ? 1.0 : 0.92 + 0.08 * uStrength);
}
