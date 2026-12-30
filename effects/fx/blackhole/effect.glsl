uniform float p_size;   // @label("Size") @range(0.5, 1.8) @default(1.45)
uniform float p_tilt;   // @label("Tilt") @range(-1.5, 1.5) @default(-0.8)
uniform vec2  p_offset; // @label("Position") @range(-1.0, 1.0) @default(0.0, 0.04)
uniform float p_glow;   // @label("Glow") @range(0.0, 2.0) @default(1.0)
uniform float p_dust;   // @label("Dust") @range(0.3, 1.6) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// ---- Black hole: Gargantua. Every ray of light is followed back past the hole, which bends it, so the far half of ----
// ---- one flat disc of gas is seen arched over the top, and its underside again below. Lengths: the horizon is 1.   ----

vec2 blackhole_turn(vec2 d, float a) { return vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); }

// Three sizes of cloud, 0 to 1.
float blackhole_cloud(vec2 p) {
    return 0.56 * vnoise(p) + 0.28 * vnoise(p * 2.03 + 1.7) + 0.16 * vnoise(p * 4.1 + 5.2);
}

// Light (rgb) and cover (a) of the gas at one point of the disc. The hole is at 0, and z points away from the viewer.
vec4 blackhole_gas(vec3 at, float t, float seed, float dust) {
    float r = length(at.xz);
    // The near half thins out sooner, or it would hide everything below the hole.
    float far = length(vec2(at.x, at.z * (at.z < 0.0 ? 1.75 : 1.0)));
    if (r < 2.75 || far > 21.0) return vec4(0.0);
    vec2 d = at.xz / r;
    float ring = sqrt(r), arm = 1.5 * log(r);
    // Drawn out along the orbits. The fine threads run faster than the broad clouds, as if the gas was shearing.
    float broad = blackhole_cloud(blackhole_turn(d, arm - t * 0.10) * 3.0 + ring * vec2(3.1, 2.3) + seed);
    float fine = blackhole_cloud(blackhole_turn(d, arm - t * 0.17) * 11.0 + ring * vec2(13.0, 10.0) + seed * 1.7);
    float hair = vnoise(blackhole_turn(d, -t * 0.24) * 17.0 + ring * vec2(61.0, 47.0) + seed);
    float n = sat((broad * 0.46 + fine * 0.36 + hair * 0.18 - 0.5) * 2.9 + 0.5);

    // White-hot close in, then tan, rust and grey dust.
    float at1 = r + (n - 0.5) * 2.4;
    vec3 tone = mix(vec3(1.0, 0.95, 0.89), vec3(1.0, 0.62, 0.39), smoothstep(4.6, 8.0, at1));
    tone = mix(tone, vec3(0.62, 0.28, 0.16), smoothstep(7.6, 11.0, at1));
    tone = mix(tone, vec3(0.34, 0.29, 0.28), smoothstep(11.5, 16.0, at1));
    vec3 light = tone * (0.12 + 1.25 * n * n + 0.35 * n) * (0.34 + 5.6 * exp(-(r - 2.75) * 0.38));

    // The near half is seen against the light: dark dust with embers in it.
    float near = smoothstep(1.2, -3.2, at.z);
    vec3 ember = mix(vec3(0.012, 0.007, 0.006), vec3(0.40, 0.125, 0.045), smoothstep(0.25, 0.9, n));
    ember += vec3(1.0, 0.56, 0.27) * 1.1 * n * n * n * n;
    ember *= (0.25 + 1.5 * exp(-(r - 2.75) * 0.15)) * (0.25 + 1.5 * smoothstep(0.28, 0.72, broad));
    light = mix(light, ember, near);

    // The side that turns towards you is a little brighter.
    light *= 1.0 - 0.22 * d.x;
    float edge = smoothstep(2.75, 3.5, r + 0.5 * (n - 0.5)) * smoothstep(20.0, 8.0, far + 5.0 * (0.5 - broad));
    float cover = edge * mix(0.30 + 0.85 * n, 0.42 + 0.9 * broad + 0.3 * n, near) * dust;
    return vec4(light, sat(cover));
}

// The gas has some depth: look at it above and below the middle too, in the order the ray meets them.
// deep is the way from one look to the next. Gives the light already weighed by the cover.
vec4 blackhole_layers(vec3 hit, vec3 deep, float t, float dust, int looks) {
    vec4 g = blackhole_gas(hit - deep, t, 0.0, dust);
    vec4 sum = vec4(g.rgb * g.a, g.a);
    if (looks > 0) { g = blackhole_gas(hit, t, 5.3, dust); sum += (1.0 - sum.a) * vec4(g.rgb * g.a, g.a); }
    if (looks > 1) { g = blackhole_gas(hit + deep, t, 11.9, dust); sum += (1.0 - sum.a) * vec4(g.rgb * g.a, g.a); }
    return sum;
}

// Small stars, one to a cell. d is where the ray ends up looking.
float blackhole_stars(vec2 d, float cells, float seed) {
    vec2 g = d * cells, c = floor(g), h = hash2(c + seed);
    float mag = hash(c + seed + 9.0);
    if (mag < 0.72) return 0.0;
    return exp(-sq(length(fract(g) - 0.25 - 0.5 * h) / 0.045)) * sq((mag - 0.72) / 0.28);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float fit = min(iResolution.x, iResolution.y);
    // p: 1 is the edge of the shadow, x runs along the disc and y up from it.
    vec2 p = ((fragCoord - (0.5 + p_offset * vec2(0.5, 0.22)) * iResolution.xy) / fit) / (0.215 * p_size);
    float px = 1.0 / (fit * 0.215 * p_size);
    p = vec2(p.x * cos(p_tilt) + p.y * sin(p_tilt), p.y * cos(p_tilt) - p.x * sin(p_tilt));

    // The viewer floats just above the disc, and drifts a little.
    float inc = 0.125 + 0.018 * sin(iTime * 0.21);
    vec3 eye = 40.0 * vec3(0.0, sin(inc), -cos(inc)), ahead = vec3(0.0, -sin(inc), cos(inc)), up = vec3(0.0, cos(inc), sin(inc));
    vec3 v = normalize(ahead + (vec3(p.x, 0.0, 0.0) + up * p.y) * 0.0651);
    float b = length(cross(eye, v)), h2 = b * b;
    // Rays that pass closer than this fall in. The edge is an exact circle.
    float inside = smoothstep(px * 1.6, -px * 1.6, b - 2.598);
    // Straight on to where the pull begins to count.
    float to = -dot(eye, v), rest = 24.0 * 24.0 - h2;
    vec3 x = eye + v * (to - sqrt(max(rest, 0.0)));

    vec3 col = vec3(0.0);
    float cover = 0.0, clean = 1.0;
    // Seen from above the disc, the arc below the hole would be much thinner than the one above it. even is how much
    // nearer (in 1 / distance) the light below has to land on the disc to be as thick as the top, and round.
    float steep = abs(p.y) / max(length(p), 0.001), even = inc / b * (1.0 + 1.0 / max(steep, 0.1));
    float tuck = smoothstep(0.12, 0.34, steep);              // the arc below goes in under the disc at both ends
    bool below = p.y < 0.0, seen = false;
    for (int i = 0; i < 60; i++) {
        float r2 = dot(x, x), r = sqrt(r2);
        if (r < 1.1 || cover > 0.985 || (r > 24.5 && dot(x, v) > 0.0)) break;
        float dt = r * (r < 5.0 ? 0.105 : 0.15);
        // Half a push, a step, half a push: this keeps the path true with few steps.
        v += x * (-0.75 * h2 * dt / (r2 * r2 * r));
        vec3 next = x + v * dt;
        float n2 = dot(next, next);
        v += next * (-0.75 * h2 * dt / (n2 * n2 * sqrt(n2)));
        if (x.y * next.y < 0.0) {
            vec3 hit = mix(x, next, x.y / (x.y - next.y));
            vec3 deep = v * min(0.16 / max(abs(v.y), 0.02), 1.5);
            bool under = v.y > 0.0;
            if (under && below) {
                float reach = length(hit.xz);
                hit *= 1.0 / (1.0 + reach * even);
                clean *= tuck;
                seen = true;
            }
            vec4 g = blackhole_layers(hit, deep, iTime, p_dust * 0.62 * clean, DETAIL);
            col += (1.0 - cover) * g.rgb * (under ? 0.85 : 1.0);
            cover += (1.0 - cover) * g.a;
            // Closest to the hole the second and later sights of the disc are finer than a pixel: the skimming light below stands for them.
            clean = smoothstep(0.2, 0.5, b - 2.598);
        }
        x = next;
    }

    // The outer part of the arc below: rays that would meet the disc too far out, or never.
    if (below && !seen && b > 2.6 && x.y < 0.0 && dot(x, x) > 400.0) {
        float rise = v.y / -x.y, nearer = rise / (1.0 + length(x.xz) * max(rise, 0.0)) + even;
        if (nearer > 0.045) {
            vec4 g = blackhole_layers(vec3(normalize(x.xz * rise + v.xz) / nearer, 0.0).xzy, v * min(0.16 / max(abs(v.y), 0.02), 1.5), iTime, p_dust * 0.62 * tuck, DETAIL);
            col += (1.0 - cover) * g.rgb * 0.85;
            cover += (1.0 - cover) * g.a;
        }
    }

    // Light that skims the hole: it fills the space in to the edge of the shadow and melts into the dark there.
    float off = b - 2.598, rim = length(p);
    float melt = smoothstep(-0.16, 0.60, off);
    float skim = melt * melt * exp(-max(off - 0.55, 0.0) * 2.2) * (0.70 + 0.60 * vnoise(p / max(rim, 0.001) * 2.5 + off * vec2(13.0, 9.0) + iTime * 0.12));
    col += (1.0 - cover) * (vec3(1.0, 0.92, 0.86) * 2.7 * skim + vec3(0.30, 0.19, 0.14) * 0.20 * exp(-sq(off / 0.9)));
    cover += (1.0 - cover) * sat(skim);

    // What lies behind: far stars, pushed aside and drawn out by the bending.
    if (inside < 1.0) {
        vec3 d = normalize(v);
        vec2 sky = d.xy / (1.0 + abs(d.z)) + step(0.0, -d.z) * 7.0;
        float far = smoothstep(0.35, 1.3, off) * (blackhole_stars(sky, 95.0, 3.0) + 0.55 * blackhole_stars(sky, 210.0, 8.0));
        float mist = fbm(sky * 3.0 + 4.0) * fbm(sky * 7.0 + 9.0);
        vec3 back = vec3(0.80, 0.90, 1.0) * far * 1.5 + vec3(0.020, 0.034, 0.038) * (0.35 + 2.2 * mist);
        col += back * (1.0 - cover) * smoothstep(0.0, 0.6, off);
    }

    // The glow a camera would catch: round the arch, and where the disc meets the hole on both sides.
    float lift = p.y + 0.02;
    float arch = exp(-abs(rim - 1.75) * 2.6) * smoothstep(0.0, 0.7, abs(p.y)) * smoothstep(1.0, 1.6, rim);
    float flare = exp(-abs(lift - 0.05) * (lift > 0.05 ? 3.2 : 6.5)) * exp(-sq((abs(p.x) - 1.45) / 0.95));
    float wide = exp(-rim * 0.62) * smoothstep(-1.6, 0.6, p.y);
    float dim = 1.0 - 0.80 * smoothstep(1.2, 0.8, rim) * max(smoothstep(-0.25, 0.25, p.y), smoothstep(-0.5, -0.8, p.y)) - 0.6 * inside * smoothstep(0.25, -0.25, p.y) * smoothstep(-0.8, -0.5, p.y);
    col += p_glow * dim * (vec3(1.0, 0.80, 0.62) * (0.30 * arch + 0.55 * flare) + vec3(0.62, 0.36, 0.22) * 0.30 * wide);

    col = 1.0 - exp(-col * (1.15 + 0.35 * uStrength));
    col += (hash(fragCoord + fract(iTime) * 61.0) - 0.5) * 0.012;
    fragColor = vec4(sat(col), uLive > 0.5 ? 1.0 : 0.94 + 0.06 * uStrength);
}
