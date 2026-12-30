uniform float p_stars;  // @label("Streak amount") @range(0.3, 1.7) @default(1.0)
uniform float p_length; // @label("Streak length") @range(0.4, 2.0) @default(1.0)
uniform float p_sky;    // @label("Stars behind") @range(0.0, 1.6) @default(1.0)
uniform float p_colour; // @label("Colour") @range(0.0, 1.6) @default(1.0)

// One ring of streaks. The screen is cut into "many" slices around the middle, with one line of stars in each.
// a is the direction from 0 to 1, r the distance, go how far the ship has flown, px the size of a pixel.
vec3 warpspeed_streaks(float a, float r, float many, float go, float px, float amount, float len, float tint) {
    float x = a * many, id = mod(floor(x), many);
    vec2 h = hash2(vec2(id, many));
    // A star at depth z shows at 1/z from the middle, so equal steps in depth give short dashes far away
    // and long lines close by. u is 0 at the head and grows towards the middle.
    float q = (0.05 + 0.2 * h.x) / r + go * (0.5 + 0.6 * h.y) + h.x * 17.0;
    float turn = mod(floor(q), 61.0), u = fract(q);
    vec2 k = hash2(vec2(id + 0.37 * many, turn + 3.0)), c = hash2(vec2(turn + 11.0, id + many));
    float on = step(1.0 - 0.5 * amount, k.x);
    // As thin as a hair everywhere: measured on the screen, not as a share of the slice.
    float slice = 6.28318 * r / many;
    float off = (fract(x) - 0.3 - 0.4 * k.y) * slice;
    float wide = (0.0007 + 0.0032 * r) * (0.6 + 0.9 * c.x), w = max(wide, 0.75 * px);
    // Red, green and blue part a little near the edges, as through a lens.
    vec3 side = (vec3(off) + vec3(-1.0, 0.0, 1.0) * 0.0035 * r * tint) / w;
    vec3 line = exp(-side * side) * (wide / w);
    float body = exp(-u * (5.5 + 5.0 * c.y) / len) * smoothstep(0.0, 0.02, u) * smoothstep(1.0, 0.8, u);
    // Mostly white and ice blue, some sea green, a few warm pink.
    vec3 hue = mix(vec3(0.78, 0.88, 1.0), vec3(0.3, 0.95, 0.8), step(0.52, c.y));
    hue = mix(hue, vec3(0.38, 0.5, 1.0), step(0.72, c.y));
    hue = mix(hue, vec3(1.0, 0.42, 0.5), step(0.88, c.y));
    hue = mix(vec3(0.9, 0.95, 1.0), hue, sat(tint));
    return hue * line * (on * body * (0.35 + 1.3 * k.y * k.y));
}

// Small round stars in a grid. They stay put on the grid, and the grid slowly grows.
vec3 warpspeed_sky(vec2 p, float cells, float seed, float t, float px) {
    vec2 g = p * cells, n = floor(g), f = fract(g) - 0.5;
    vec2 h = hash2(n + seed), k = hash2(n + seed + 41.0);
    float d = length(f - (h - 0.5) * 0.7) / cells;
    float big = sq(sq(sq(k.x))), size = max(0.0009 + 0.0032 * big, 0.7 * px);
    float glow = exp(-d * d / (size * size)) + 0.22 * big * exp(-d / (size * 2.6));
    float blink = 0.75 + 0.25 * sin(t * (1.0 + 3.0 * h.y) + h.x * 40.0);
    return mix(vec3(0.28, 0.34, 1.0), vec3(0.8, 0.88, 1.0), k.y * k.y) * (glow * blink * (0.25 + 0.95 * big) * step(0.42, k.x)
        * smoothstep(0.3, 0.62, vnoise(n * 0.23 + seed)));   // in drifts, not spread evenly
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float px = 1.0 / iResolution.x;
    vec2 p = vec2(uv.x - 0.5, (uv.y - 0.5) * iResolution.y * px);
    p += 0.014 * vec2(sin(iTime * 0.7), cos(iTime * 0.9));     // the ship is never quite still
    float r = max(length(p), 0.004);
    vec2 dir = p / r;
    float a = atan(p.y, p.x) / 6.28318 + 0.5;
    // Now and then the engines surge: faster, longer and brighter.
    float wave = sin(iTime * 0.55), surge = smoothstep(0.1, 1.0, wave);
    float go = iTime * 1.15 - 1.1 * cos(iTime * 0.55);

    // Deep space: night blue, with blue and violet clouds rushing past on some sides.
    vec3 col = vec3(0.006, 0.008, 0.03) + vec3(0.004, 0.012, 0.045) * smoothstep(0.1, 0.9, r);
    float gas = fbm(dir * 1.5 + vec2(4.0, 1.0) + vec2(0.35, 0.2) * log(r) - vec2(go * 0.16, go * 0.06));
    float gas2 = fbm(dir.yx * 1.9 + vec2(9.0, 3.0) + 0.4 * log(r) - go * 0.12);
    float far = smoothstep(0.1, 0.75, r);
    col += vec3(0.008, 0.04, 0.18) * (sq(smoothstep(0.36, 0.8, gas)) * 1.5 * far * p_colour);
    col += vec3(0.09, 0.022, 0.16) * (sq(smoothstep(0.42, 0.85, gas2)) * 1.6 * far * p_colour);

    // The stars behind: three grids that grow and take turns, so the sky comes closer without end.
    if (p_sky > 0.0) {
        for (int i = 0; i < 3; i++) {
            float ph = go * 0.035 + float(i) / 3.0, near = fract(ph);
            float seed = 7.0 * mod(floor(ph), 37.0) + 131.0 * float(i);
            col += warpspeed_sky(p, mix(44.0, 17.0, near), seed, iTime, px) * (1.5 * sin(3.14159 * near) * p_sky * smoothstep(0.02, 0.14, r));
        }
    }

    // The streaks, from the many far ones to the few close ones.
    float len = p_length * (0.85 + 0.75 * surge);
    vec3 rush = warpspeed_streaks(a, r, 210.0, go * 0.8, px, p_stars, len, p_colour) * 0.8;
    rush += warpspeed_streaks(a, r, 150.0, go, px, p_stars, len, p_colour);
    rush += warpspeed_streaks(a, r, 97.0, go * 1.2, px, p_stars, len, p_colour) * 1.2;
    rush += warpspeed_streaks(a, r, 58.0, go * 1.5, px, p_stars, len, p_colour) * 1.5;
    rush += warpspeed_streaks(a, r, 31.0, go * 1.9, px, p_stars * 0.8, len * 1.2, p_colour) * 1.8;
    // The middle stays dark, so the place you are headed for is a deep hole and the text is easy to read.
    float open = smoothstep(0.05, 0.3, r);
    col += rush * (open * (1.0 + 0.7 * surge) * (0.7 + 0.45 * uStrength));
    col = 1.0 - exp(-col * 1.5);

    if (uLive > 0.5) {
        // The phone's own picture is pulled outwards with the stars.
        vec3 back = vec3(0.0);
        for (int i = 0; i < 8; i++) back += scr(0.5 + (uv - 0.5) * (1.0 - float(i) * 0.05 * (0.5 + surge)));
        fragColor = vec4(sat(back / 8.0 * (0.16 * far) + col), 1.0); return;
    }
    fragColor = vec4(col, 0.95);
}
