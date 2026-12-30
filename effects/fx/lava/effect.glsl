uniform float p_heat;     // @label("Heat") @range(0.4, 1.6) @default(1.0)
uniform float p_flow;     // @label("Flow") @range(0.2, 2.5) @default(1.0)
uniform float p_width;    // @label("River width") @range(0.5, 1.6) @default(1.0)
uniform float p_crust;    // @label("Crust") @range(0.0, 1.0) @default(0.5)
uniform float p_smoke;    // @label("Smoke") @range(0.0, 1.5) @default(1.0)
uniform float p_fountain; // @label("Fountain") @range(0.0, 1.6) @default(1.0)
uniform float p_sparks;   // @label("Sparks near you") @range(0.0, 1.5) @default(0.8)
// @detail("Low", "Medium", "High") @default(2)

// Dusk over dark land, seen from low above it: a cone throws up lava on the skyline, and a river of it winds
// towards us, parting round islands and joining again. The land is a true flat ground: x is across, z is how far off.

// The colour of hot rock: black, dark red, orange, yellow and nearly white.
vec3 lava_glow(float h) {
    vec3 c = vec3(0.46, 0.022, 0.008) * smoothstep(0.02, 0.36, h);
    c = mix(c, vec3(0.98, 0.20, 0.030), smoothstep(0.26, 0.60, h));
    c = mix(c, vec3(1.0, 0.55, 0.13), smoothstep(0.55, 0.85, h));
    return mix(c, vec3(1.0, 0.90, 0.58), smoothstep(0.85, 1.25, h));
}

// The rafts of crust on the river. Gives x: how far from the edge of a raft, y: a number for the raft.
vec2 lava_rafts(vec2 p) {
    vec2 n = floor(p), f = p - n, who = n;
    float a = 9.0, b = 9.0;
    for (int i = 0; i < 9; i++) {
        vec2 g = vec2(float(i - (i / 3) * 3), float(i / 3)) - 1.0;
        vec2 r = g + 0.1 + 0.8 * hash2(n + g + 17.0) - f;
        float d = length(r);
        if (d < a) { b = a; a = d; who = n + g; }
        else if (d < b) b = d;
    }
    return vec2(b - a, hash(who + 5.0));
}

// Where the river runs at distance z. Gives x and y: the middles of its two arms, z: how far they are apart.
vec3 lava_arms(float z) {
    float far_ = min(z, 13.0);
    float mid = (0.05 + 0.060 * far_) * sin(z * 1.02 + 3.7) + 0.035 * sin(z * 2.7 + 1.0);
    float gap = (0.13 + 0.045 * far_) * smoothstep(-0.25, 0.80, sin(z * 1.21 - 2.35));
    return vec3(mid - gap, mid + gap * 0.92 + 0.03 * sin(z * 3.7), gap);
}

// How far the ground at g is outside the river: below 0 is lava. plain: 1 close by, 0 far off where fine detail is lost.
float lava_shore(vec2 g, float broad, float plain) {
    vec3 arm = lava_arms(g.y), next = lava_arms(g.y + 0.04);
    vec2 lean = (next.xy - arm.xy) / 0.04;
    vec2 off = abs(vec2(g.x) - arm.xy) / sqrt(1.0 + lean * lean);
    float wide_ = broad * (0.115 + 0.022 * sin(g.y * 1.9) + 0.055 * smoothstep(0.10, 0.0, arm.z) + 0.006 * min(g.y, 12.0) + 0.085 * smoothstep(2.3, 1.2, g.y));
    float e = min(off.x - wide_, off.y - wide_ * (0.80 + 0.20 * sin(g.y * 1.6 + 2.0)));
    e += 0.105 * (vnoise(g * vec2(5.5, 4.0) + 40.0) - 0.5) + 0.045 * (vnoise(g * vec2(17.0, 13.0) + 7.0) - 0.5) * plain;
    // Small islands of rock standing in the stream.
    float isle = vnoise(g * vec2(7.0, 4.4) + 80.0) + 0.30 * vnoise(g * vec2(23.0, 17.0) + 20.0) - 1.0 - 0.22 * smoothstep(2.3, 1.7, g.y);
    return max(e, isle * 0.34);
}

// The height of the rock on the banks.
float lava_rock(vec2 g, float plain) {
    float h = vnoise(g * vec2(6.0, 5.0)) * 0.55 + vnoise(g * vec2(15.0, 13.0) + 9.0) * 0.30;
    if (plain > 0.05) h += (vnoise(g * vec2(41.0, 36.0) + 4.0) * 0.19 + (DETAIL > 1 ? vnoise(g * vec2(97.0, 88.0)) * 0.12 : 0.06)) * plain;
    return h;
}

// The skyline at x.
float lava_ridge(float x) {
    return 0.026 * vnoise(vec2(x * 3.0, 4.0)) + 0.012 * vnoise(vec2(x * 11.0, 9.0)) + 0.004 * vnoise(vec2(x * 37.0, 2.0));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y);
    vec2 p = uv * iResolution.xy / unit;
    float wide = iResolution.x / unit, tall = iResolution.y / unit;
    float heat = p_heat * (0.74 + 0.32 * uStrength);

    float level = 0.215 * tall;                                      // the horizon
    vec2 vent = vec2(0.5 * wide + 0.07, level - 0.062);              // the mouth of the cone
    float dx = p.x - vent.x;
    float flank = sat((abs(dx) - 0.014) / 0.165);                    // straight steep sides that spread at the foot
    float cone = 0.070 * (1.0 - flank) * (1.0 - 0.45 * flank) + 0.006 * (vnoise(vec2(p.x * 75.0, 5.0)) - 0.5) * step(0.014, abs(dx));
    float sky = level + 0.004 - max(lava_ridge(p.x), cone);
    float beat = 0.80 + 0.20 * vnoise(vec2(iTime * 2.3, 1.0));       // the vent flickers
    vec2 away = p - vent;
    float far_ = length(away * vec2(0.75, 1.0));

    vec3 col;
    vec3 dusk = vec3(0.075, 0.020, 0.042);                           // what the distance fades into
    if (p.y < sky) {
        // The sky, and smoke lit red from below.
        col = mix(vec3(0.050, 0.032, 0.095), vec3(0.150, 0.030, 0.062), uv.y / 0.2);
        // Smoke is flattened towards the skyline too, so the sky reaches away from us.
        float lift = 0.55 / (level - p.y + 0.16);
        vec2 q = vec2((p.x - vent.x) * lift * 0.85, lift * 1.7) + vec2(-iTime * 0.014, iTime * 0.022);
        float curl = vnoise(q * 1.3 + 7.0);
        float puff = DETAIL > 0 ? fbm(q * 1.6 + 0.55 * curl) : vnoise(q * 1.9 + 0.55 * curl) * 0.6 + vnoise(q * 4.1) * 0.35;
        float thick = smoothstep(0.24, 0.72, puff) * p_smoke;
        col += vec3(0.78, 0.075, 0.036) * thick * (0.70 * exp(-far_ * 3.6) + 0.40 * exp(-far_ * 1.4)) * heat * (0.85 + 0.25 * beat);
        float low = vnoise(p * vec2(4.0, 9.0) + vec2(-iTime * 0.025, 3.0));
        col = mix(col, dusk, 0.75 * smoothstep(0.10, 0.0, sky - p.y - 0.09 * (low - 0.3)) * smoothstep(0.05, 0.24, abs(dx)) * min(p_smoke, 1.0));
    } else if (p.y < level + 0.004) {
        // The cone and the hills, dark against the sky, and the stream that runs down from the mouth.
        float fall = sat((p.y - vent.y) / (level - vent.y));
        col = mix(vec3(0.030, 0.012, 0.024), dusk, 0.45 + 0.4 * fall);
        col += vec3(0.50, 0.040, 0.012) * exp(-abs(dx) * 26.0) * (0.35 + 0.5 * vnoise(p * vec2(90.0, 50.0))) * heat;
        float track = 0.010 * sin(fall * 5.0) + 0.004 * sin(fall * 13.0);
        col = mix(col, lava_glow((0.86 - 0.18 * fall) * heat), smoothstep(0.0055 + 0.004 * fall, 0.0015, abs(dx - track)));
    } else {
        // The ground. A point at depth dy under the horizon is 2 / dy away, and the width there is worth 1 / dy.
        float reach = (tall - level) / 1.70;
        float dy = (p.y - level) / reach;
        vec2 g = vec2(dx / reach * mix(1.0, 0.72, sat(wide - 1.0)) + 0.07 * smoothstep(0.0, 1.7, dy), 2.0) / dy;
        float plain = smoothstep(9.0, 2.5, g.y);                     // 1 close to us
        float broad = p_width * (0.90 + 0.14 * uStrength);
        float e = lava_shore(g, broad, plain);
        float grit = 0.0009 * g.y * (1.0 + 0.30 * g.y);              // the size of a pixel on the ground
        float run = iTime * p_flow * 0.075;

        vec3 land = vec3(0.0);
        if (e > -grit) {
            // Rock, red and rough beside the river, blue where only the dusk reaches it.
            float out_ = max(e, 0.0);
            float h0 = lava_rock(g, plain), h1 = lava_rock(g + vec2(0.009, 0.015), plain), h2 = lava_rock(g - vec2(0.015, 0.0), plain);
            vec3 arm = lava_arms(g.y);
            float turn = g.x > 0.5 * (arm.x + arm.y) ? 1.0 : -1.0;   // which side of us the light is on
            float blue = sat(0.36 + 3.6 * (h0 - h1));
            float red = sat(0.40 + 3.4 * turn * (h0 - h2) + 1.6 * (h0 - h1));
            land = vec3(0.040, 0.044, 0.088) * (0.20 + 2.2 * blue * blue) * (0.55 + 0.7 * h0);
            float reachOf = 1.0 + 0.10 * g.y;
            land += vec3(0.95, 0.105, 0.020) * (0.75 * exp(-out_ * 17.0 / reachOf) + 0.17 * exp(-out_ * 4.5 / reachOf)) * (0.12 + 1.15 * red * red) * heat;
            // Embers in the cracks near the banks.
            float crumb = vnoise(g * vec2(90.0, 80.0) + 3.0) * 0.6 + vnoise(g * vec2(24.0, 20.0) + 12.0) * 0.4;
            land += lava_glow(0.62 * heat) * smoothstep(0.80, 0.92, crumb) * exp(-out_ * 13.0) * plain;
        }
        col = land;
        float inside = smoothstep(grit, -grit, e);
        if (inside > 0.0) {
            // The river lies below its banks: look past the edge, down to the melt or to the wall on the far side.
            vec2 r = g * 1.030;
            float d = lava_shore(r, broad, plain);
            vec3 melt;
            vec3 arm = lava_arms(r.y);
            float mid = 0.5 * (arm.x + arm.y);
            vec2 m = vec2(r.x - mid * 0.85, r.y + run);              // m moves with the lava, towards us
            vec2 rag = vec2(vnoise(m * 9.0), vnoise(m * 9.0 + 31.0)) - 0.5;
            if (DETAIL > 0) rag += 0.45 * (vec2(vnoise(m * 26.0 + 8.0), vnoise(m * 26.0 + 53.0)) - 0.5) * plain;
            float torn = vnoise(m * vec2(4.0, 2.2));
            // Plates of crust: big and dark close to us, lost in the glow far off.
            vec2 raft = lava_rafts(m * vec2(17.0, 12.0) + rag * 1.1);
            float gap = 0.04 + 0.17 * torn;
            float solid = smoothstep(gap, gap + 0.10, raft.x) * smoothstep(0.02, 0.35, raft.y + 0.35 * p_crust) * sat(0.45 + 0.90 * p_crust) * smoothstep(0.002, 0.050, -d);
            float ripple = vnoise(m * vec2(24.0, 62.0) + rag * 5.0);
            if (DETAIL > 1) ripple = mix(ripple, vnoise(m * vec2(70.0, 120.0) + rag * 4.0), 0.40 * plain);
            float h = 0.64 + 0.26 * (torn - 0.5) + 0.36 * (ripple - 0.5);
            h += 0.26 * smoothstep(gap, 0.0, raft.x) * smoothstep(0.30, 0.65, torn);
                        // It rubs the banks and stays bright there.
            h += (0.62 * exp(d * 42.0) + 0.14 * exp(d * 14.0)) * (0.50 + 0.70 * vnoise(vec2(r.x * 9.0, r.y * 7.0 + run * 5.0)));
            h = mix(0.70, h, 0.40 + 0.60 * plain);
            // The skin of a plate: nearly black in the middle, still red at its edge.
            float grainy = vnoise(m * vec2(48.0, 40.0)) * 0.6 + vnoise(m * vec2(115.0, 95.0)) * 0.4;
            float skin = 0.15 + 0.26 * smoothstep(gap + 0.22, gap, raft.x) + 0.30 * (ripple - 0.4) + 0.16 * (grainy - 0.5);
            h = mix(h, skin, solid * (0.26 + 0.62 * plain));
            melt = lava_glow(h * heat);
            // A cool sheen of dusk on the plates close to us.
            melt += vec3(0.105, 0.088, 0.115) * solid * plain * smoothstep(0.35, 0.85, 0.5 * ripple + 0.5 * grainy);
            // The wall of the far bank, lit from below.
            float wall = smoothstep(-grit, grit, d);
            float foot = sat(1.0 - d * 14.0);
            vec3 cliff = vec3(0.90, 0.130, 0.022) * (0.10 + 0.90 * foot * foot) * (0.25 + 1.10 * vnoise(vec2(g.x * 46.0, g.y * 34.0))) * heat;
            melt = mix(melt, cliff, wall);
            col = mix(col, melt, inside);
        }
        // Distance: smoke and dusk lie between us and what is far off.
        float drift = vnoise(p * vec2(3.0, 14.0) + vec2(-iTime * 0.03, 0.0));
        float haze = 1.0 - exp(-g.y * 0.030 * (0.45 + 0.75 * p_smoke) * (0.7 + 0.6 * drift));
        col = mix(col, mix(dusk, vec3(0.26, 0.030, 0.024) * heat, exp(-abs(dx) * 5.0) * 0.8), haze);
        // The air over the river glows.
        col += vec3(0.60, 0.050, 0.010) * 0.10 * exp(-max(e, 0.0) * 5.0) * heat;
    }

    float heart = length((away + vec2(0.0, 0.010)) * vec2(0.8, 1.0));
    col += (vec3(1.0, 0.42, 0.10) * 0.55 * exp(-heart * 42.0) + vec3(0.9, 0.09, 0.02) * 0.24 * exp(-heart * 13.0)) * beat * p_fountain * heat;

    // The fountain: a torn flame, and clots thrown out that fall back.
    if (p_fountain > 0.0 && abs(away.x) < 0.30 && away.y < 0.05 && away.y > -0.30) {
        float up = -away.y / (0.070 * p_fountain);
        float sway = 0.016 * (vnoise(vec2(iTime * 1.1, up * 1.5 - iTime * 2.0)) - 0.5) * up;
        float girth = 0.019 * (1.0 - 0.55 * sat(up)) * (0.65 + 0.7 * vnoise(vec2(away.x * 70.0 + 9.0, up * 3.0 + iTime * 3.2)));
        float jet = smoothstep(1.0, 0.25, abs(away.x - sway) / girth) * smoothstep(-0.12, 0.02, up) * smoothstep(1.25, 0.35, up + 0.5 * vnoise(vec2(away.x * 90.0, iTime * 3.0)));
        col = mix(col, lava_glow((1.30 - 0.45 * sat(up)) * heat), jet);
        for (int i = 0; i < 14; i++) {
            if (DETAIL < 1 && i > 6) break;
            float k = float(i);
            float clock = iTime * (0.55 + 0.25 * hash(vec2(k, 3.0))) + k * 0.31;
            float f = clock - floor(clock);
            vec2 h = hash2(vec2(floor(clock), k));
            vec2 at = vec2((h.x - 0.5) * 0.13 * f, -(0.18 + 0.20 * h.y) * p_fountain * f + 0.32 * p_fountain * f * f - 0.008);
            float d = length(away - at);
            col += lava_glow((1.1 - 0.55 * f) * heat) * smoothstep(0.0026, 0.0008, d) * smoothstep(1.0, 0.75, f);
        }
    }

    // Sparks in the air between us and the river: the nearer, the bigger, softer and faster.
    if (p_sparks > 0.0) {
        for (int i = 0; i < 12; i++) {
            if (DETAIL < 1 && i > 6) break;
            float k = float(i);
            float near_ = fract(k * 0.618);
            near_ *= near_;
            float clock = iTime * (0.10 + 0.14 * near_) + hash(vec2(k, 7.0)) * 9.0;
            float f = clock - floor(clock);
            vec2 h = hash2(vec2(floor(clock), k + 60.0));
            vec2 at = vec2(h.x * wide + 0.05 * sin(f * 7.0 + k) + (h.y - 0.5) * 0.25 * f, mix(tall * (0.45 + 0.60 * near_ + 0.15 * h.y), level * 0.9, f * (0.35 + 0.6 * near_)));
            float size = mix(0.0016, 0.0075, near_);
            float d = length((p - at) * vec2(1.0, 0.8));
            if (d > 0.06) continue;
            float glim = smoothstep(size, size * (0.55 - 0.45 * near_), d) * mix(1.0, 0.55, near_) + 0.10 * exp(-d * 90.0);
            col += lava_glow((1.0 - 0.45 * f) * heat) * glim * smoothstep(0.0, 0.08, f) * smoothstep(1.0, 0.70, f) * p_sparks;
        }
    }
    fragColor = vec4(sat(col), uLive > 0.5 ? 1.0 : 0.97);
}
