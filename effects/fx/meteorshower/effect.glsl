uniform float p_meteors; // @label("Meteors") @range(0.2, 2.0) @default(1.0)
uniform float p_size;    // @label("Size") @range(0.6, 1.6) @default(1.0)
uniform float p_stars;   // @label("Stars") @range(0.2, 1.5) @default(1.0)
uniform float p_turn;    // @label("Star movement") @range(0.0, 3.0) @default(1.0)
uniform bool  p_trees;   // @label("Trees") @default(true)
// @detail("Low", "Medium", "High") @default(2)

// ---- Meteor shower: as a camera sees it on a clear night. Stars turning slowly, and meteors that are gone in half a second. ----
// Lengths are in parts of the shorter side of the screen, and y goes down. px is one pixel.

// One depth of stars, one to a cell. Most are faint and a few are bright, from orange to blue. low is how near the ground it is.
vec3 meteorshower_stars(vec2 p, float cell, float seed, float amount, float px, float t, float low) {
    vec2 g = p / cell, n = floor(g), h = hash2(n + seed), k = hash2(n + seed + 31.0);
    if (hash(n + seed + 7.0) > amount) return vec3(0.0);
    float d = length(fract(g) - 0.2 - 0.6 * h) * cell, mag = k.x * k.x * k.x * k.x;
    float wide = px * (0.8 + 1.0 * mag);
    float light = (0.24 + 1.7 * mag) * exp(-sq(d / wide)) + 0.10 * mag * mag * exp(-d / (px * 3.5)) * smoothstep(0.2 * cell, 0.1 * cell, d);
    // The air makes them flicker, most of all low in the sky.
    light *= 1.0 - (0.12 + 0.3 * low) * (0.5 + 0.5 * sin(t * (5.0 + 6.0 * h.x) + 40.0 * h.y) * sin(t * (3.1 + 2.0 * k.y) + 20.0 * h.x));
    vec3 tint = k.y < 0.3 ? mix(vec3(1.0, 0.66, 0.42), vec3(1.0, 0.9, 0.78), k.y / 0.3) : mix(vec3(0.95, 0.97, 1.0), vec3(0.62, 0.76, 1.0), (k.y - 0.3) / 0.7);
    return tint * light;
}

// How brightly a meteor burns at u of its way, 0 to 1: it swells, flares up near the end and dies.
float meteorshower_burn(float u, float flare) {
    return smoothstep(0.0, 0.45, u) * smoothstep(1.02, 0.9, u) * (0.55 + 0.45 * u) + flare * exp(-sq((u - 0.8) / 0.06));
}

// A bare tree far off, growing up from q = 0 to about 1. Gives the distance to its nearest branch.
float meteorshower_tree(vec2 q, float seed) {
    float d = 10.0, len = 0.20, w = 0.020, id = 1.0;
    q.x += 0.02 * sin(q.y * 9.0 + seed);
    for (int i = 0; i < 10; i++) {
        float y = clamp(q.y, 0.0, len);
        d = min(d, length(q - vec2(0.0, y)) - w * (1.0 - 0.3 * y / len));
        // Each branch splits in two, and every one has a length and a lean of its own.
        float fork = q.x < 0.0 ? 0.0 : 1.0;
        q.y -= len * (0.86 + 0.14 * fork);
        id = mod(id * 2.0 + fork, 1021.0);
        vec2 h = hash2(vec2(id, seed));
        float a = (0.20 + 0.42 * h.x) * (1.0 - 2.0 * fork);
        q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a));
        len = max(len * (0.72 + 0.22 * h.y), 0.035);
        w *= 0.66;
    }
    return d;
}

// The same tree three times over, as three boughs from one foot, for a thick crown. How dark it is.
float meteorshower_crown(vec2 q, float seed, float px) {
    if (abs(q.x) > 0.95 || q.y < -0.1 || q.y > 1.3) return 0.0;
    float d = meteorshower_tree(q, seed);
    d = min(d, meteorshower_tree(vec2(q.x * 0.88 + q.y * 0.48, q.y * 0.88 - q.x * 0.48) * 1.12, seed + 3.0));
    d = min(d, meteorshower_tree(vec2(q.x * 0.86 - q.y * 0.51, q.y * 0.86 + q.x * 0.51) * 1.15, seed + 5.0));
    return smoothstep(px * 1.1, -px * 0.6, d);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float fit = min(iResolution.x, iResolution.y), px = max(1.0 / fit, 0.0009), t = iTime + 40.0;
    vec2 p = vec2(fragCoord.x, iResolution.y - fragCoord.y) / fit;
    float wide = iResolution.x / fit, tall = iResolution.y / fit, land = tall * 0.955;
    float high = sat(1.0 - p.y / land), low = sq(1.0 - high);

    // The night: blue-black above, with the far glow of a town along the ground.
    vec3 col = mix(vec3(0.074, 0.090, 0.130), vec3(0.016, 0.024, 0.054), smoothstep(0.0, 0.75, high));
    col += vec3(0.170, 0.120, 0.078) * exp(-high * 7.0) * (0.75 + 0.25 * sin(p.x * 2.6 / wide + 0.6));

    // The sky turns round a point up to the left, as it does through a night, only faster.
    float turn = 0.0055 * p_turn * t, co = cos(turn), si = sin(turn);
    vec2 pole = vec2(-0.25 * wide, 0.12 * tall), r = p - pole;
    r = vec2(r.x * co + r.y * si, r.y * co - r.x * si);
    // The Milky Way: a band of light too fine to see as stars, with dark lanes in it.
    float across = dot(r - vec2(0.75, 0.35), vec2(0.86, -0.51)), band = exp(-sq(across / 0.30));
    float dust = fbm(r * 3.2 + 7.0), lane = smoothstep(0.42, 0.72, fbm(r * vec2(5.0, 4.0) + 19.0)) * exp(-sq(across / 0.13));
    float milk = band * (0.35 + 0.9 * dust) * (1.0 - 0.75 * lane);
    col += vec3(0.100, 0.104, 0.138) * milk * p_stars * smoothstep(0.0, 0.5, high);
    // The stars, fewer and dimmer in the haze near the ground.
    float clear = smoothstep(-0.02, 0.35, high) * p_stars, crowd = 0.35 + 0.55 * milk + 0.25 * vnoise(r * 4.0);
    vec3 stars = meteorshower_stars(r, 0.075, 3.0, 0.55, px * 1.15, t, low) + meteorshower_stars(r, 0.036, 11.0, crowd, px, t, low) * 0.7;
    if (DETAIL > 0) stars += meteorshower_stars(r, 0.021, 23.0, crowd * 0.9, px, t, low) * 0.42;
    if (DETAIL > 1) stars += meteorshower_stars(r + 0.4, 0.19, 41.0, 0.7, px * 1.6, t, low) * 1.25;
    // Thin cloud drifting by.
    float cloud = smoothstep(0.48, 0.85, fbm(vec2(p.x * 1.5 - 0.02 * t, p.y * 3.4 + 0.006 * t))) * (0.25 + 0.75 * low);
    stars *= 1.0 - 0.75 * cloud;
    col += (vec3(0.040, 0.036, 0.034) + vec3(0.05, 0.034, 0.02) * low) * cloud;

    // Meteors. All come from one far point above the screen, so they spread out as they fall.
    vec2 source = vec2(0.72 * wide, -0.30 * tall);
    vec3 fire = vec3(0.0);
    float flash = 0.0;
    for (int i = 0; i < 12; i++) {
        if (DETAIL < 1 && i > 7) break;
        float fi = float(i), wait = 2.6 + 2.2 * hash(vec2(fi, 2.0)), clock = t / wait + hash(vec2(fi, 5.0)), n = mod(floor(clock), 512.0);
        vec2 h = hash2(vec2(n, fi * 3.0 + 1.0)), k = hash2(vec2(n + 0.5, fi * 3.0 + 2.0));
        if (hash(vec2(n, fi + 60.0)) > 0.42 * p_meteors) continue;
        // Most are faint. One in seven or so is a fireball.
        float ball = smoothstep(0.84, 0.92, k.x), mag = 0.32 + 0.55 * k.x * k.x + 0.75 * ball;
        vec2 mid = vec2((-0.05 + 1.1 * h.x) * wide, (0.05 + 0.68 * h.y) * tall), dir = normalize(mid - source), side = vec2(dir.y, -dir.x);
        float len = (0.22 + 0.36 * k.y) * (0.6 + 0.35 * length(mid - source)) * (1.0 + 0.5 * ball), last = 0.34 + 0.3 * k.y + 0.35 * ball;
        float age = fract(clock) * wait, fade = 0.20 + 0.16 * mag + 0.55 * ball;
        if (age > last + 5.0 * fade) continue;
        vec2 q = p - mid + dir * len * 0.5;
        float along = dot(q, dir), off = dot(q, side), at = len * min(age / last, 1.0);
        float flare = (0.25 + 0.9 * ball) * step(0.35, h.x), burn = meteorshower_burn(at / len, flare), spent = exp(-max(age - last, 0.0) * 16.0);
        flash += ball * burn * spent;
        if (abs(off) > 0.16) continue;
        // The line it leaves: hair-thin and straight. It stays where it was drawn, and fades.
        if (along > 0.0 && along < at) {
            float u = along / len, since = age - u * last;
            float drift = ball * 0.0035 * since * (vnoise(vec2(along * 9.0, fi + n)) - 0.5);
            float thin = px * (0.85 + 0.85 * mag * p_size) * (1.0 + 1.2 * ball * since);
            float line = exp(-sq((off + drift) / thin)) * exp(-since / fade) * meteorshower_burn(u, flare * 0.6) * (0.5 + 0.8 * mag);
            fire += mix(vec3(0.50, 1.0, 0.78), vec3(1.0, 0.84, 0.66), smoothstep(0.35, 0.95, u)) * line;
        }
        // The head: a short white capsule, blunt in front and drawn out behind.
        float x = along - at, body = px * (2.0 + 2.6 * mag) * p_size, back = body * (4.5 + 3.0 * mag);
        float shape = exp(-sq(off / (body * (x < 0.0 ? 1.0 - 0.55 * sat(-x / back) : 1.0)))) * (x > 0.0 ? exp(-sq(x / body)) : exp(-sq(x / back)));
        float halo = exp(-length(vec2(off, x)) / (body * 3.2)) * 0.22 + ball * exp(-length(vec2(off, x)) / 0.045) * 0.10;
        fire += (vec3(0.95, 1.0, 0.98) * shape * 2.6 + vec3(0.45, 0.95, 0.85) * halo) * burn * spent * (0.35 + mag);
    }
    // A fireball lights up the whole sky for a moment.
    flash = min(flash, 1.6);
    col += vec3(0.040, 0.062, 0.070) * flash * (0.6 + 0.8 * cloud + 0.5 * low);
    col += (stars * clear + fire) * (0.75 + 0.35 * uStrength) * smoothstep(-0.01, 0.05, land - p.y + 0.05);

    if (p_trees) {
        // Far woods, then nearer bushes, and one bare tree against the glow.
        float woods = land - 0.035 - 0.055 * vnoise(vec2(p.x * 4.0, 3.0)) - 0.030 * vnoise(vec2(p.x * 17.0, 8.0)) - 0.014 * vnoise(vec2(p.x * 70.0, 5.0));
        col = mix(col, vec3(0.026, 0.028, 0.036) + vec3(0.010, 0.015, 0.016) * flash, smoothstep(-px * 2.0, px * 2.0, p.y - woods));
        float dark = 0.0;
        dark = meteorshower_crown(vec2(p.x - 0.30 * wide, land + 0.01 - p.y) / 0.36, 4.0, px / 0.36);
        if (DETAIL > 0) dark = max(dark, meteorshower_crown(vec2(p.x - 0.95 * wide, land + 0.02 - p.y) / 0.25, 9.0, px / 0.25));
        float bush = land + 0.02 - 0.075 * vnoise(vec2(p.x * 3.1 + 5.0, 1.0)) - 0.035 * vnoise(vec2(p.x * 13.0, 2.0)) - 0.022 * vnoise(vec2(p.x * 48.0, 6.0)) - 0.012 * vnoise(vec2(p.x * 130.0, 4.0));
        dark = max(dark, smoothstep(-px * 1.5, px * 1.5, p.y - bush));
        col = mix(col, vec3(0.006, 0.006, 0.008), dark);
    }
    // A touch of grain, which also keeps the dark smooth.
    col += (hash(fragCoord + fract(t) * 61.0) - 0.5) * 0.010;
    fragColor = vec4(sat(col), uLive > 0.5 ? 1.0 : 0.94 + 0.06 * uStrength);
}
