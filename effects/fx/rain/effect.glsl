uniform float p_rain;    // @label("Rain") @range(0.0, 1.5) @default(1.0)
uniform float p_fall;    // @label("Fall speed") @range(0.0, 2.0) @default(0.5)
uniform float p_fog;     // @label("Fog") @range(0.0, 1.5) @default(0.7)
uniform float p_refract; // @label("Lens") @range(0.0, 2.0) @default(1.0)
uniform float p_lights;  // @label("Lights") @range(0.2, 2.0) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// ---- Rain on glass: a city at night, out of focus behind a wet window. Each drop is a lens that shows it upside down. ----
// Lengths are in parts of the shorter side of the screen, and y goes down.

vec3 rain_colour(float pick) {
    if (pick < 0.40) return vec3(1.0, 0.58, 0.20);
    if (pick < 0.58) return vec3(1.0, 0.82, 0.55);
    if (pick < 0.72) return vec3(1.0, 0.16, 0.12);
    if (pick < 0.86) return vec3(0.25, 0.62, 1.0);
    if (pick < 0.94) return vec3(0.20, 0.95, 0.70);
    return vec3(0.85, 0.35, 1.0);
}

// Lights out of focus: round discs, one to a cell, small enough never to be cut. blur is their size, 0 to 1.
// They are found from top to low on the screen, fewer towards the top.
vec3 rain_discs(vec2 p, float cell, float seed, float blur, float amount, float top, float low, float t) {
    vec2 g = p / cell + vec2(seed * 0.37, seed * 0.71), n = floor(g);
    vec2 h = hash2(n + seed), k = hash2(n + seed + 40.0);
    float mid = (n.y + 0.5 - seed * 0.71) * cell;
    if (k.x > amount * smoothstep(top, mix(top, low, 0.6), mid) * step(mid, low)) return vec3(0.0);
    float rad = mix(0.06, 0.17 + 0.15 * h.x, blur), d = length(fract(g) - 0.5 - (h - 0.5) * 0.3);
    float soft = mix(0.05, 0.045, blur);
    // A little light round it, gone before the edge of the cell.
    vec2 to = abs(fract(g) - 0.5);
    float halo = 0.22 * blur * exp(-max(d - rad, 0.0) * 9.0) * smoothstep(rad - soft, rad, d) * smoothstep(0.5, 0.34, max(to.x, to.y));
    // A little brighter at the rim, as real lenses draw them.
    float disc = smoothstep(rad + soft, rad - soft, d) * (0.75 + 0.4 * smoothstep(rad * 0.5, rad, d)) + halo;
    return rain_colour(k.y) * disc * (0.3 + 1.2 * h.y * h.y) * mix(2.6, 1.25, blur) * (0.92 + 0.08 * sin(t * (1.0 + 3.0 * h.x) + 30.0 * h.y));
}

// The city. line is how high the street is on the screen.
vec3 rain_city(vec2 p, float line, float tall, float blur, float lights, float t) {
    float up = sat((line - p.y) / line), down = sat((p.y - line) / (tall - line));
    vec3 col = mix(vec3(0.10, 0.075, 0.11), vec3(0.014, 0.022, 0.055), smoothstep(0.0, 0.8, up));
    col = mix(col, vec3(0.018, 0.016, 0.028), smoothstep(0.0, 0.5, down));
    col += vec3(0.42, 0.17, 0.06) * exp(-abs(p.y - line) * 5.0) * 0.55 * lights;
    // Towers as soft dark blocks with a glow of their own.
    float tower = 0.0, w = 0.03 + 0.05 * blur;
    for (int i = 0; i < 2; i++) {
        float x = p.x * (3.2 + 1.9 * float(i)) + 4.0 * float(i), n = floor(x), h = hash(vec2(n, 3.0 + float(i)));
        float top = line - (0.25 + 0.75 * h) * line * (0.72 - 0.2 * float(i));
        tower = max(tower, smoothstep(top - w, top + w, p.y) * smoothstep(0.0, 0.16, fract(x)) * smoothstep(1.0, 0.84, fract(x)) * smoothstep(line + 0.04, line - 0.04, p.y));
    }
    col = mix(col, vec3(0.03, 0.034, 0.065), 0.65 * tower);
    float roof = 0.3 * line;
    vec3 sum = rain_discs(p, 0.075, 1.0, blur, 0.7, roof, line, t) * 0.6 + rain_discs(p, 0.105, 3.0, blur, 0.6, roof, line + 0.05, t) * 0.75;
    sum += rain_discs(p, 0.17, 5.0, blur, 0.5, roof + 0.1, line + 0.1, t);
    // The street: lamps and cars, bigger and closer to the bottom, slowly passing.
    float low = smoothstep(line - 0.16, line + 0.02, p.y);
    sum += rain_discs(vec2(p.x + 0.018 * t, p.y), 0.24, 9.0, blur, 0.7, line - 0.25, line + 0.45 * (tall - line), t);
    sum += rain_discs(vec2(p.x - 0.026 * t, p.y), 0.36, 14.0, blur, 0.55, line - 0.2, tall + 1.0, t) * 0.8;
    // Their shine on the wet road.
    col += vec3(0.5, 0.22, 0.09) * lights * 0.22 * low * vnoise(vec2(p.x * 7.0, p.y * 1.5)) * (1.0 - 0.5 * down);
    return col + sum * lights;
}

// Drops that sit still, grow and dry. xy is where on the drop the place is, -1 to 1, z how much of a drop it is.
vec3 rain_still(vec2 p, float cell, float seed, float amount, float t, float px) {
    // The cells are turned, so that no rows show.
    float co = cos(seed * 0.7 + 0.3), si = sin(seed * 0.7 + 0.3);
    vec2 g = vec2(p.x * co - p.y * si, p.x * si + p.y * co) / cell, n = floor(g), h = hash2(n + seed), k = hash2(n + seed + 17.0);
    float life = fract(t * (0.02 + 0.03 * k.y) + k.x), rad = (0.09 + 0.25 * h.x * h.x) * smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.85, life);
    if (hash(n + seed + 5.0) > amount || rad < 0.02) return vec3(0.0);
    vec2 q = (fract(g) - 0.5 - (hash2(n + seed + 29.0) - 0.5) * (0.92 - 2.2 * rad)) / rad;
    q = vec2(q.x * co + q.y * si, q.y * co - q.x * si);
    q.y *= 0.88 + 0.1 * q.y;   // heavier at the bottom
    float d = length(q) * (1.0 + 0.07 * sin(atan(q.y, q.x) * 2.0 + 20.0 * k.x) + 0.05 * sin(atan(q.y, q.x) * 3.0 + 40.0 * k.y));
    return vec3(q, smoothstep(1.0, 1.0 - clamp(2.0 * px / (rad * cell), 0.03, 0.6), d));
}

// Drops that run down, each with a trail: x and y as above, z the drop, w how far the trail has wiped the fog away.
vec4 rain_run(vec2 p, float cell, float seed, float amount, float t, float px) {
    float x = p.x / cell + seed * 0.13, col = floor(x), high = 1.15;
    vec2 h = hash2(vec2(col, seed));
    // They stick, then slip.
    float slide = t * (0.16 + 0.2 * h.x) + h.y * 9.0, y = p.y / high - slide - 0.09 * sin(slide * 21.0) - 0.035 * sin(slide * 47.0), row = floor(y);
    vec2 k = hash2(vec2(col + 3.0, row + seed));
    if (k.x > amount) return vec4(0.0);
    // The way down is a crooked line that stays put on the glass.
    float bend = 0.13 * sin(p.y * 8.0 + 30.0 * h.x) + 0.07 * sin(p.y * 19.0 + 50.0 * h.y);
    float off = (fract(x) - 0.5 - (k.y - 0.5) * 0.24 - bend) * cell, back = (0.86 - fract(y)) * high;
    float rad = cell * (0.13 + 0.07 * k.y);
    vec2 q = vec2(off, -back) / rad;
    q.y = q.y > 0.0 ? q.y * 0.95 : q.y * 0.62;   // drawn out upwards
    float narrow = q.y < 0.0 ? 1.0 - 0.3 * q.y : 1.0, d = length(vec2(q.x * narrow, q.y));
    vec3 drop = vec3(q, smoothstep(1.0, 1.0 - clamp(2.0 * px / rad, 0.03, 0.6), d));
    float wiped = smoothstep(0.0, rad, back) * smoothstep(0.85, 0.25, back), path = rad * (0.75 - 0.35 * sat(back));
    float clear = wiped * smoothstep(path, path * 0.55, abs(off));
    // Beads left behind in the trail.
    float b = p.y * 46.0, n = floor(b);
    vec2 m = hash2(vec2(n, col + seed * 7.0));
    float bead = (0.12 + 0.36 * m.x * m.x) / 46.0 * smoothstep(0.95, 0.3, back) * step(rad * 1.5, back);
    vec2 z = vec2(off - (m.y - 0.5) * path, (fract(b) - 0.5) / 46.0) / max(bead, 1e-4);
    float on = smoothstep(1.0, 1.0 - clamp(2.0 * px / max(bead, 1e-4), 0.05, 0.9), length(z)) * step(0.0015, bead);
    if (on > drop.z) drop = vec3(z, on);
    return vec4(drop, max(clear, drop.z));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float fit = min(iResolution.x, iResolution.y), t = iTime + 30.0, px = 1.0 / fit;
    vec2 p = vec2(fragCoord.x, iResolution.y - fragCoord.y) / fit;
    float tall = iResolution.y / fit, line = 0.66 * tall, run = t * (0.15 + 1.7 * p_fall);

    vec3 drop = vec3(0.0);
    float clear = 0.0;
    vec3 one = rain_still(p, 0.034, 1.0, 0.5 * p_rain, t, px);
    if (one.z > drop.z) drop = one;
    if (DETAIL > 0) { one = rain_still(p + 0.013, 0.021, 2.0, 0.45 * p_rain, t, px); if (one.z > drop.z) drop = one; }
    one = rain_still(p, 0.085, 3.0, 0.5 * p_rain, t, px);
    if (one.z > drop.z) drop = one;
    one = rain_still(p + 0.05, 0.15, 4.0, 0.3 * p_rain, t, px);
    if (one.z > drop.z) drop = one;
    vec4 way = rain_run(p, 0.125, 5.0, 0.42 * p_rain, run, px);
    clear = way.w;
    if (way.z > 0.0 && way.w > 0.0 && way.z >= drop.z * 0.5) drop = way.xyz;
    way = rain_run(p + vec2(0.04, 0.3), 0.21, 6.0, 0.4 * p_rain, run * 1.2, px);
    clear = max(clear, way.w);
    if (way.z > 0.0 && way.z >= drop.z * 0.5) drop = way.xyz;
    drop.z *= step(0.001, p_rain);

    // Through the glass: far out of focus, and milky where the fog has not been wiped away.
    vec3 col = rain_city(p, line, tall, 1.0, p_lights, t);
    float mist = p_fog * (0.62 + 0.3 * fbm(p * 3.0)) * (1.0 - clear);
    vec3 haze = mix(vec3(0.075, 0.085, 0.125), vec3(0.20, 0.12, 0.085) * (0.5 + 0.5 * p_lights), exp(-abs(p.y - line) * 2.2));
    col = mix(col, col * 0.7 + haze * 0.8, sat(mist * 0.85));

    if (drop.z > 0.0) {
        // Through a drop: the whole city, small, sharp and upside down.
        float d2 = min(dot(drop.xy, drop.xy), 1.0), bulge = 0.35 + 0.65 * d2;
        vec2 look = vec2(p.x, mix(p.y, line, 0.75)) - drop.xy * bulge * vec2(0.42, 0.62) * p_refract;
        vec3 seen = rain_city(look, line, tall, 0.35, p_lights, t) * 1.25 + 0.02;
        seen *= 1.0 - 0.8 * smoothstep(0.45, 1.0, d2) * (0.65 - 0.35 * drop.y);
        // Light caught at the lower edge, and a small highlight near the top.
        seen += vec3(0.75, 0.62, 0.55) * 0.42 * smoothstep(0.35, 0.95, d2) * smoothstep(0.1, 0.95, drop.y);
        vec2 spot = drop.xy - vec2(-0.32, -0.42);
        seen += vec3(0.9, 0.95, 1.0) * 0.85 * exp(-dot(spot, spot) * 26.0);
        col = mix(col, seen, drop.z);
    }
    vec2 rim = (p - 0.5 * vec2(iResolution.x / fit, tall)) / vec2(iResolution.x / fit, tall);
    col *= 1.0 - 0.55 * dot(rim, rim);
    fragColor = vec4(1.0 - exp(-col * (1.35 + 0.2 * uStrength)), 1.0);
}
