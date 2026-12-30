uniform float p_glow;   // @label("Glow") @range(0.4, 1.6) @default(1.0)
uniform float p_many;   // @label("How many") @range(0.2, 1.0) @default(0.7)
uniform float p_moon;   // @label("Moonlight") @range(0.0, 1.5) @default(1.0)
uniform float p_mist;   // @label("Mist") @range(0.0, 1.5) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// Fireflies on a grid, each wandering inside its own square. size: how big a square is, body: how big the lamp is,
// soft: 0 for a sharp dot, 1 for one that is out of focus.
// Gives x: the lamp, y: the light round it, z: how yellow it is.
vec3 fireflies_swarm(vec2 p, float t, float size, float seed, float body, float soft, float many, float tall) {
    vec2 g = p / size, c = floor(g - 0.5);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        vec2 id = c + vec2(float(i - (i / 2) * 2), float(i / 2));
        vec2 h = hash2(id + seed), k = hash2(id + seed + 31.7);
        // Most of them keep to the lower half, above the grass.
        float up = (id.y + 0.5) * size / tall;
        float home = smoothstep(0.02, 0.45, up) * smoothstep(1.0, 0.86, up);
        if (k.x > many * (0.25 + 0.75 * home)) continue;
        float w = t * (0.35 + 0.35 * h.x) + h.y * 40.0;
        vec2 at = id + 0.5 + 0.17 * vec2(sin(w), cos(w * 0.83 + h.x * 6.0)) + 0.07 * vec2(sin(w * 2.7 + k.y * 6.0), cos(w * 3.1));
        float d = length(g - at) * size;
        if (d > size * 0.72) continue;
        // It lights up quickly and goes out slowly.
        float beat = fract(t * (0.16 + 0.12 * k.y) + h.x * 7.0);
        float lit = smoothstep(0.0, 0.10, beat) * smoothstep(0.80, 0.22, beat);
        if (lit <= 0.0) continue;
        float edge_ = smoothstep(0.72, 0.30, d / size);
        float lamp = mix(exp(-sq(d / body)), smoothstep(body * 1.25, body * 0.85, d) * (0.55 + 0.45 * smoothstep(0.4 * body, body, d)), soft);
        float halo = body / (d + body * 1.5) * edge_ * edge_;
        sum += vec3(lamp, halo, h.y * (lamp + halo)) * lit;
    }
    return sum;
}

// A row of trunks. foot: where they stand. Gives x: how much of a trunk is here, y: which side of it, -1 to 1.
vec2 fireflies_trunks(vec2 p, float many, float seed, float foot, float thick) {
    float x = p.x * many + seed, id = floor(x);
    vec2 h = hash2(vec2(id, seed)), k = hash2(vec2(id, seed + 9.0));
    if (k.x < 0.22) return vec2(0.0);
    float up = foot - p.y;
    float at = 0.5 + 0.28 * (h.x - 0.5) + 0.10 * (k.y - 0.5) * up * 2.0 + 0.05 * sin(up * (3.0 + 3.0 * h.y) + h.x * 9.0);
    float half_ = thick * (0.45 + 0.75 * h.y) * (1.0 - 0.22 * up + 0.9 * exp(-max(up, 0.0) * 16.0));
    float side = (fract(x) - at) / half_ + 0.16 * (vnoise(vec2(p.y * 16.0, id + seed)) - 0.5);
    return vec2(smoothstep(1.06, 0.94, abs(side)), side);
}

// Blades of grass. up: the height above the ground.
float fireflies_grass(float x, float up, float many, float high, float sway) {
    float cover = 0.0;
    for (int i = 0; i < 2; i++) {
        float bent = (x + float(i) * 0.317) * many;
        float id = floor(bent + sway * up * many);
        vec2 h = hash2(vec2(id, many + float(i) * 5.0));
        float t = up / (high * (0.35 + 0.65 * h.x));
        if (t > 1.0) continue;
        float at = 0.5 + (h.y - 0.5) * 0.7 * t * t;
        float f = fract(bent + sway * up * many);
        cover = max(cover, smoothstep(0.0, 0.10, 0.30 * (1.0 - t) - abs(f - at) + 0.04));
    }
    return cover;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y);
    vec2 p = uv * iResolution.xy / unit;
    float wide = iResolution.x / unit, tall = iResolution.y / unit;
    float t = iTime, y = uv.y;

    // Moonlight falling through the wood, on slow mist.
    float mist = fbm(vec2(p.x * 1.7 + t * 0.035, p.y * 2.6 - t * 0.012));
    vec2 moon = vec2(0.66 * wide, -0.25);
    vec2 ray = p - moon;
    float fan = ray.x / max(ray.y, 0.05);
    float shafts = smoothstep(0.35, 0.85, vnoise(vec2(fan * 9.0 + t * 0.03, 3.0)) * 0.65 + vnoise(vec2(fan * 23.0 - t * 0.05, 8.0)) * 0.35);
    float clearing = exp(-sq((p.x - 0.54 * wide) / (0.42 * wide)) - sq((y - 0.50) / 0.42));
    vec3 col = mix(vec3(0.030, 0.085, 0.150), vec3(0.045, 0.165, 0.180), smoothstep(0.0, 0.6, y));
    col += vec3(0.13, 0.40, 0.36) * clearing * (0.35 + 0.9 * mist * p_mist) * (0.35 + 0.65 * p_moon);
    col += vec3(0.16, 0.30, 0.34) * shafts * clearing * (0.25 + 0.75 * mist) * p_moon * 1.1;

    // Trees, row after row, each row darker and nearer, with mist between them.
    vec2 far = fireflies_trunks(p, 9.0, 2.0, tall * 0.80, 0.17);
    col = mix(col, col * 0.62 + vec3(0.004, 0.018, 0.022), far.x * 0.85);
    vec3 fly = vec3(0.0), one;
    vec3 green = vec3(0.62, 1.0, 0.20), gold = vec3(1.0, 0.80, 0.26);
    if (DETAIL > 0) {
        one = fireflies_swarm(p, t * 0.8, 0.115, 3.0, 0.0044, 0.0, p_many * 0.8, tall);
        col += mix(green, gold, sat(one.z / max(one.x + one.y, 0.001))) * (one.x * 1.1 + one.y * 0.30) * p_glow * uStrength;
    }
    vec2 mid = fireflies_trunks(p, 5.0, 5.0, tall * 0.86, 0.20);
    vec3 bark = vec3(0.012, 0.050, 0.060) + vec3(0.05, 0.12, 0.12) * smoothstep(0.35, 1.0, mid.y) * clearing * p_moon;
    col = mix(col, bark, mid.x * 0.92);
    // The ground, with mist lying on it.
    float ground = smoothstep(0.76, 0.90, y + 0.03 * (mist - 0.5));
    col = mix(col, vec3(0.012, 0.070, 0.060), ground * 0.85);
    col += vec3(0.08, 0.24, 0.21) * p_mist * smoothstep(0.35, 0.75, mist) * exp(-sq((y - 0.79) / 0.07));

    // The ones you can follow with your eyes.
    one = fireflies_swarm(p, t, 0.29, 11.0, 0.0105, 0.0, p_many, tall);
    vec3 tint = mix(green, gold, sat(one.z / max(one.x + one.y, 0.001)));
    vec3 light = (mix(tint, vec3(1.0, 1.0, 0.82), 0.55) * one.x * 1.7 + tint * one.y * 0.85) * p_glow * uStrength;
    float shine = one.y * p_glow;
    col += light;

    // Two old trees close by, one on each side, with branches reaching in.
    float left = p.x, right = wide - p.x;
    float near = min(left, right);
    if (near < 0.42) {
        float who = left < right ? 0.0 : 1.0;
        float up = tall * 0.93 - p.y;
        float trunk = (who < 0.5 ? 0.060 : 0.038) + 0.018 * sin(up * 3.1 + who * 2.0) + 0.012 * sin(up * 7.0 + who) + 0.10 * exp(-max(up, 0.0) * 9.0);
        float d = near - trunk;
        for (int i = 0; i < 4; i++) {
            float k = float(i), h = hash(vec2(k, who + 3.0));
            float from = tall * (0.09 + 0.115 * k + 0.05 * h);
            float reach = 0.16 + 0.16 * h, x = sat((near - 0.05) / reach);
            float way = from - 0.12 * x * x - 0.05 * x + 0.016 * sin(x * 8.0 + h * 9.0);
            if (near < 0.05 + reach) d = min(d, (abs(p.y - way) - 0.013 * (1.0 - x) - 0.001) * 0.9);
        }
        float rough = vnoise(vec2(near * 70.0, p.y * 9.0));
        float body = smoothstep(0.003, -0.003, d + 0.005 * (rough - 0.5));
        vec3 wood = vec3(0.006, 0.020, 0.024) * (0.6 + 0.8 * rough);
        wood += (vec3(0.05, 0.13, 0.13) * p_moon * 0.5 + tint * shine * 0.5) * smoothstep(-0.045, 0.0, d) * (0.35 + 0.65 * rough);
        col = mix(col, wood, body);
    }

    // Leaves above, open in the middle where the moon looks in.
    float middle = abs(p.x / wide - 0.56) * 2.0;
    float hang = 0.30 - y * 3.4 + 0.50 * middle * middle * smoothstep(0.55, 0.1, y);
    if (hang > -0.35) {
        float wind = 0.010 * sin(t * 0.7 + p.x * 4.0);
        float leaf = 0.60 * vnoise((p + wind) * vec2(9.0, 11.0)) + 0.28 * vnoise((p + wind * 1.6) * 27.0 + 5.0) + 0.17 * vnoise((p + wind * 2.0) * 62.0);
        float in_ = leaf + hang - 0.62;
        vec3 leaves = vec3(0.006, 0.034, 0.040) + vec3(0.05, 0.17, 0.15) * p_moon * smoothstep(0.30, 0.0, in_) * (0.35 + 0.65 * leaf) * (1.0 - middle * 0.5);
        col = mix(col, leaves, smoothstep(0.0, 0.035, in_));
    }

    // Grass in front, lit by the fireflies near it.
    float up = tall - p.y;
    if (up < 0.46) {
        float sway = 0.10 * sin(t * 0.9 + p.x * 3.0) + 0.04 * sin(t * 2.1 + p.x * 9.0);
        float back = fireflies_grass(p.x, up, 30.0, 0.40, sway);
        float front = fireflies_grass(p.x + 0.37, up, 17.0, 0.27, sway * 1.4);
        col = mix(col, vec3(0.014, 0.090, 0.070) * (0.5 + 2.6 * up) + tint * shine * 0.22, back * 0.94);
        col = mix(col, vec3(0.004, 0.034, 0.030) * (0.6 + 2.0 * up) + tint * shine * 0.12, front);
        col += light * 0.35 * max(back, front);
    }

    // A few very close ones, out of focus.
    if (DETAIL > 1) {
        one = fireflies_swarm(p, t * 0.7, 0.62, 23.0, 0.030, 1.0, p_many * 0.55, tall);
        col += mix(green, gold, 0.35) * (one.x * 0.26 + one.y * 0.05) * p_glow * uStrength;
    }
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv) * 0.30, col, 0.92), 1.0); return; }
    fragColor = vec4(col, 0.95);
}
