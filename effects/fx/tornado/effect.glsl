uniform float p_fire;   // @label("Fire") @range(0.0, 1.5) @default(1.0)
uniform float p_wide;   // @label("Width") @range(0.6, 1.8) @default(1.0)
uniform float p_place;  // @label("Position") @range(-1.0, 1.0) @default(-0.55)
uniform float p_spin;   // @label("Spin") @range(0.3, 2.0) @default(1.0)
uniform float p_day;    // @label("Daylight") @range(0.0, 1.0) @default(0.35)
uniform float p_debris; // @label("Debris") @range(0.0, 1.0) @default(0.8)
// @detail("Low", "Medium", "High") @default(2)

// ---- Tornado: a rope of smoke with fire turning inside it, over a burning field. The smoke has real depth: ----
// ---- each ray is followed through it. Lengths: 1 is the width of a phone, heights count from the ground.   ----

vec2 tornado_turn(vec2 d, float a) { return vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); }

// Smooth noise in space, 0 to 1.
float tornado_noise(vec3 p) {
    float layer = floor(p.z), f = p.z - layer;
    f = f * f * (3.0 - 2.0 * f);
    return mix(vnoise(p.xy + layer * vec2(37.3, 17.7)), vnoise(p.xy + (layer + 1.0) * vec2(37.3, 17.7)), f);
}

// How far the rope has swung to the side at one height.
float tornado_bend(float h, float t) {
    return 0.085 * sin(h * 2.1 - t * 0.42) + 0.030 * sin(h * 5.3 - t * 0.95 + 1.0) + 0.05 * h * sin(t * 0.17 + 0.6);
}

// Half the width of the rope: lumpy, opening towards the clouds.
float tornado_girth(float h, float t) {
    float lumps = 0.80 + 0.40 * vnoise(vec2(h * 7.0 - t * 0.7, 3.0));
    return (0.078 + 0.030 * h + 0.026 * h * h) * lumps;
}

// From dull red to yellow-white.
vec3 tornado_heat(float x) {
    return vec3(1.20, 0.25, 0.02) * x + vec3(0.6, 0.24, 0.03) * x * x + vec3(0.7, 0.85, 0.40) * x * x * x * x;
}

// Bare birches, one to a cell. Gives cover (x) and how much of it is pale trunk (y).
vec2 tornado_trees(vec2 p, float cell, float tall, float seed) {
    vec2 sum = vec2(0.0);
    float at = floor(p.x / cell);
    for (int i = -1; i <= 1; i++) {
        float k = at + float(i);
        vec2 h = hash2(vec2(k, seed));
        float high = tall * (0.55 + 0.6 * h.y) * step(0.30, hash(vec2(floor(k / 4.0), seed + 4.0)));
        float up = (p.y - 0.30 * tall * hash(vec2(k, seed + 2.0))) / max(high, 0.001);
        if (high < 0.001 || up > 1.0 || up < 0.0) continue;
        float x = p.x - (k + 0.2 + 0.6 * h.x) * cell - high * (0.25 * (h.y - 0.5) * up + 0.03 * (vnoise(vec2(up * 5.0, k)) - 0.5));
        float trunk = smoothstep(1.0, 0.3, abs(x) / (0.0010 + 0.009 * high * (1.0 - up))) * smoothstep(1.0, 0.5, up);
        // Twigs: thin strokes that lean outwards and climb.
        float crown = (0.34 + 0.30 * h.x) * high * sqrt(max(up - 0.02 - 0.12 * h.y, 0.0)) * (1.12 - up);
        float twig = vnoise(vec2((abs(x) - 0.30 * high * up) * 620.0 + h.x * 90.0 + 0.8 * sin(up * 13.0 + k), p.y * 40.0 + sign(x) * 7.0));
        float haze = smoothstep(1.0, 0.3, abs(x) / max(crown, 0.0005)) * (0.30 + 0.60 * smoothstep(0.35, 0.75, twig)) * smoothstep(1.0, 0.7, up);
        sum = max(sum, vec2(max(trunk * 0.8, haze), trunk));
    }
    return sum;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float unit = min(iResolution.x, iResolution.y * 0.56);
    float t = iTime, top = iResolution.y / unit;
    vec2 p = vec2((fragCoord.x - 0.5 * iResolution.x) / unit, fragCoord.y / unit);
    float skyline = 0.30 * top, base = skyline - 0.10;      // where the land ends, and where the rope touches it
    float h = p.y - base, foot = p_place * 0.4 + 0.05 * sin(t * 0.13);
    float day = 0.16 + 0.84 * p_day;

    // How much fire shows just now: it lights the land and the smoke around.
    float flick = p_fire * (0.85 + 0.3 * vnoise(vec2(t * 3.0, 1.0)));
    vec3 ember = vec3(1.0, 0.42, 0.13);

    // An overcast sky, darker towards the top, where the rope comes out of the cloud.
    float high = sat((p.y - skyline) / (top - skyline));
    vec2 c = vec2(p.x * 1.3 + t * 0.02, high * 3.4 - p.x * 0.2);
    float cloud = fbm(c + 0.8 * fbm(c * 1.7 + t * 0.03));
    vec3 col = mix(vec3(0.66, 0.65, 0.62), vec3(0.30, 0.36, 0.42), smoothstep(0.0, 0.6, high));
    col = mix(col, vec3(0.13, 0.15, 0.17) + 0.30 * vec3(0.9, 0.95, 1.0) * sq(cloud), smoothstep(0.50, 1.05, high + 0.7 * (cloud - 0.5)));
    col *= (0.82 + 0.36 * cloud) * day;
    col += ember * 0.16 * flick * exp(-high * 5.0) * exp(-sq((p.x - foot) * 1.4));

    // Far woods and fields, in strips, going pale with distance.
    float deep = (skyline - p.y) / 0.10;
    if (deep > 0.0) {
        float strips = vnoise(vec2(p.x * 2.0 + 3.0, sqrt(deep) * 9.0));
        vec3 land = mix(vec3(0.20, 0.25, 0.25), vec3(0.075, 0.075, 0.07), sat(deep * 1.4)) * (0.6 + 0.8 * strips);
        col = land * (0.35 + 0.65 * day) + ember * 0.10 * flick * sat(deep) * exp(-sq((p.x - foot) * 1.8));
    }

    // Smoke that rolls off the fire behind the rope: pale on one side, dark on the other.
    float veil = smoothstep(0.46, 0.0, h - 0.10 * vnoise(vec2(p.x * 2.5, t * 0.1))) * smoothstep(-0.06, 0.03, h);
    if (veil > 0.0) {
        vec2 m = vec2(p.x * 3.0 - t * 0.16, h * 4.2 - t * 0.20 + p.x * 0.8);
        float roll = fbm(m + 1.4 * fbm(m * 1.6 + vec2(0.0, -t * 0.12)));
        float side = smoothstep(-0.30, 0.35, p.x - foot);
        float thick = smoothstep(0.30, 0.66, roll + 0.25 * veil - 0.12) * veil;
        vec3 grey = mix(vec3(0.74, 0.77, 0.78), vec3(0.26, 0.235, 0.22), side) * (0.25 + 1.35 * roll) * (0.25 + 0.75 * day);
        grey += ember * flick * 0.55 * exp(-max(h, 0.0) * 9.0) * roll;
        col = mix(col, grey, 0.90 * thick);
    }

    // The rope.
    float mid = foot + tornado_bend(h, t), girth = tornado_girth(max(h, 0.0), t) * p_wide;
    girth *= 1.0 + 0.9 * exp(-max(h, 0.0) * 14.0) + 0.9 * smoothstep(0.80, 1.12, high) * high;
    float x = (p.x - mid) / girth;
    float bands = p_fire * smoothstep(0.35, 0.75, vnoise(vec2(h * 5.0 - t * 0.35, 8.0)));
    col += ember * 0.13 * bands * exp(-abs(x) * 0.9) * smoothstep(-0.02, 0.1, h) * smoothstep(1.0, 0.6, high);
    if (abs(x) < 1.55 && h > -0.03) {
        float span = sqrt(1.55 * 1.55 - x * x), looks = DETAIL > 1 ? 18.0 : DETAIL > 0 ? 14.0 : 10.0;
        float dz = 2.0 * span / looks, z = -span + dz * (0.42 + 0.16 * hash(fragCoord + fract(t) * 37.0));
        float spin = t * 2.6 * p_spin, v = h / 0.105, cover = 0.0;
        vec3 light = vec3(0.0);
        for (int i = 0; i < 18; i++) {
            if (float(i) >= looks || cover > 0.97) break;
            float r = length(vec2(x, z));
            // Streaks wind round the rope and climb. The fine ones turn faster.
            vec2 d1 = tornado_turn(vec2(x, z), spin + v * 0.34), d2 = tornado_turn(vec2(x, z), spin * 1.35 + v * 0.55);
            float big = tornado_noise(vec3(d1.x * 1.15, v * 1.35 - t * 0.55, d1.y * 1.15));
            float solid = 1.02 + 1.05 * (big - 0.5) - r;
            if (solid > -0.38) {
                float fold = v + 0.85 * (big - 0.5);
                float fine = tornado_noise(vec3(d2.x * 2.5, fold * 4.4 - t * 1.3, d2.y * 2.5 + 9.0));
                float hair = vnoise(vec2(d2.x * 5.0 + d2.y * 3.4 + 2.5 * fine, fold * 11.0 - t * 2.2 + d2.y * 2.5));
                float grain = 0.60 * fine + 0.40 * hair;
                solid += 0.95 * (grain - 0.5);
                float dense = sat(solid * 2.4);
                if (dense > 0.0) {
                    float a = 1.0 - exp(-dense * dz * 6.5);
                    // Folds that lie deeper are darker. Daylight comes from the left, a little.
                    float open = smoothstep(0.35, 1.25, r) * (0.35 + 0.95 * grain);
                    vec3 smoke = mix(vec3(0.035, 0.032, 0.032), vec3(0.78, 0.75, 0.72), open * (0.72 - 0.22 * x)) * (0.22 + 0.78 * day);
                    // Fire comes in patches that turn with the smoke.
                    float patchy = tornado_noise(vec3(d1.x * 0.95 + 5.0, v * 1.05 - t * 0.45, d1.y * 0.95));
                    float hot = smoothstep(0.54, 0.88, patchy + 0.60 * (grain - 0.5)) * smoothstep(0.95, 0.55, high) * smoothstep(0.0, 0.12, h);
                    smoke += tornado_heat(hot * (0.10 + 1.25 * grain)) * p_fire;
                    smoke += ember * 0.10 * bands * (1.0 - open);
                    light += (1.0 - cover) * a * smoke;
                    cover += (1.0 - cover) * a;
                }
            }
            z += dz;
        }
        float ends = smoothstep(-0.03, 0.07, h);
        col = mix(col, light / max(cover, 0.001), sat(cover * 1.03) * ends);
    }

    // The burning line at its foot, with smoke blown across.
    float row = p.y - base;
    if (row < 0.20 && row > -0.12) {
        vec2 f = vec2(p.x * 5.0 - t * 0.9, row * 11.0 - t * 1.5);
        float lick = fbm(f + 1.2 * fbm(f * 1.5 - t * 0.4));
        float near = 0.55 + 0.45 * exp(-sq((p.x - foot) * 2.2));
        float tall = (0.012 + 0.22 * sq(vnoise(vec2(p.x * 4.0 - t * 0.5, 5.0)))) * near;
        float flame = smoothstep(1.0, 0.0, abs(row + 0.01) / (row > -0.01 ? tall + 0.03 : 0.035)) * smoothstep(0.25, 0.75, lick + 0.18);
        col = mix(col, vec3(0.75, 0.52, 0.32) * (0.3 + 0.7 * day) * (0.6 + 0.6 * lick) * (0.3 + 0.7 * sat(flick)), 0.55 * smoothstep(0.10, 0.0, abs(row)) * smoothstep(0.3, 0.7, lick + 0.1));
        col += tornado_heat(flame * near * 1.1) * min(flick, 1.5) * 0.9;
    }

    // The near field: burnt black, with rows of bare trees lit from behind.
    float field = base - 0.035 - p.y;
    float soil = smoothstep(0.0, 0.03, field + 0.012 * (vnoise(vec2(p.x * 14.0, 2.0)) - 0.5));
    if (soil > 0.0) {
        float far = 1.0 / (0.10 + field);
        float rough = fbm(vec2(p.x * far * 0.9, far * 3.2)) * 0.6 + 0.4 * fbm(vec2(p.x * 22.0, p.y * 70.0));
        vec3 earth = mix(vec3(0.010, 0.010, 0.012), vec3(0.24, 0.19, 0.12), sq(smoothstep(0.38, 0.80, rough))) * (0.35 + 0.8 * day);
        earth += ember * 0.42 * flick * exp(-field * 13.0) * (0.3 + rough) * (0.5 + 0.5 * exp(-sq((p.x - foot) * 1.8)));
        col = mix(col, earth, soil);
    }
    for (int i = 0; i < 3; i++) {
        float k = float(i), root = base - 0.050 - 0.026 * k - 0.026 * k * k + 0.012 * (vnoise(vec2(p.x * 5.0, k)) - 0.5);
        float tall = 0.080 + 0.020 * k + 0.012 * k * k;
        if (p.y < root || p.y > root + tall * 1.5) continue;
        vec2 wood = tornado_trees(vec2(p.x + 0.013 * k, p.y - root), 0.011 + 0.005 * k + 0.004 * k * k, tall, 11.0 + k * 7.0);
        float lit = exp(-(p.y - root) * 5.0) * (1.0 - 0.26 * k);
        vec3 bark = mix(vec3(0.20, 0.135, 0.075), vec3(0.46, 0.38, 0.28), wood.y) * (0.22 + 0.7 * day);
        bark += vec3(1.0, 0.52, 0.20) * flick * lit * (0.34 + 0.25 * wood.y) * (0.45 + 0.55 * exp(-sq((p.x - foot) * 1.6)));
        col = mix(col, bark, wood.x * (0.80 - 0.08 * k));
    }

    // Boards, leaves and sparks carried round it.
    for (int i = 0; i < 20; i++) {
        if (h < -0.04) break;
        float k = float(i);
        // One to each strip of height, so most of them can be passed over at once.
        float climb = fract((k + 0.5) / 20.0 + t * 0.022), lift = climb * (top - base) * 0.8;
        if (abs(h - lift) > 0.035 || hash(vec2(k, 2.0)) >= p_debris) continue;
        vec2 q = hash2(vec2(k, 5.0)), w = hash2(vec2(k, 9.0));
        float a = t * (2.4 - 1.1 * climb) * p_spin * (0.7 + 0.5 * w.x) + q.y * 6.28;
        float out1 = tornado_girth(lift, t) * p_wide * 1.3 + 0.05 + 0.30 * w.y * w.y;
        vec2 l = p - vec2(foot + tornado_bend(lift, t) + cos(a) * out1, base + lift + 0.03 * sin(a) * out1);
        if (dot(l, l) > 0.0035) continue;
        if (sin(a) > 0.0 && abs(x) < 1.0) continue;         // behind the rope
        // Smeared along its way.
        float size = 0.0040 + 0.0070 * w.x * w.x;
        l = tornado_turn(l, 0.35 * sin(k * 2.4) + 0.2 * cos(a));
        float smear = size * (1.4 + 2.2 * abs(sin(a)));
        float bit = smoothstep(1.0, 0.35, length(l / vec2(smear, size * (0.35 + 0.3 * abs(sin(t * 5.0 + k)))))) * smoothstep(0.0, 0.06, climb) * smoothstep(1.0, 0.85, climb);
        vec3 tint = w.y > 0.72 ? tornado_heat(0.8) * min(p_fire, 1.0) : vec3(0.05, 0.05, 0.045) * (0.4 + day);
        col = mix(col, tint, 0.85 * bit);
    }

    col = 1.0 - exp(-col * (1.25 + 0.25 * uStrength));
    col = mix(vec3(dot(col, vec3(0.3, 0.6, 0.1))), col, 1.08);
    col += (hash(fragCoord + fract(t) * 61.0) - 0.5) * 0.014;
    fragColor = vec4(sat(col), uLive > 0.5 ? 1.0 : 0.92 + 0.08 * uStrength);
}
