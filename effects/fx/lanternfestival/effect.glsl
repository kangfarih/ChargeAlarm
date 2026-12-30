uniform float p_lanterns; // @label("Lanterns") @range(0.5, 2.0) @default(1.0)
uniform float p_warmth;   // @label("Warmth") @range(0.0, 2.0) @default(1.0)
uniform float p_wind;     // @label("Wind") @range(0.0, 2.0) @default(1.0)
uniform bool  p_lake;     // @label("Lake") @default(true)
// @detail("Low", "Medium", "High") @default(2)

// ---- Lantern festival: paper sky lanterns with a flame inside, rising over a lake at night. ----
// Lengths are in parts of the shorter side of the screen, and y goes down.

// One lantern. q is the place seen from its middle, where 1 is half its height. The light is in rgb, how solid it is in a.
vec4 lanternfestival_lantern(vec2 q, float seed, float t, float soft) {
    // The paper: a dome on top, then slowly narrower down to the ring.
    float top = sat((-0.3 - q.y) / 0.7), wide = q.y < -0.3 ? 0.74 * sqrt(max(1.0 - top * top, 0.0)) : mix(0.74, 0.5, sq(sat((q.y + 0.3) / 1.3)));
    float body = smoothstep(soft, -soft, abs(q.x) - wide) * smoothstep(1.0 + soft, 1.0 - soft, q.y) * smoothstep(-1.0 - soft, -1.0 + soft, q.y);
    float flick = 0.86 + 0.14 * vnoise(vec2(t * 5.0 + seed * 9.0, seed)) + 0.06 * sin(t * 17.0 + seed * 40.0);
    // The flame lights the paper from inside: nearly white low down, deep orange at the top and round the sides.
    float round = sat(abs(q.x) / max(wide, 0.05)), fire = exp(-dot(q - vec2(0.0, 0.72), (q - vec2(0.0, 0.72)) * vec2(2.6, 0.95)));
    float light = (0.3 + 1.25 * fire) * (1.0 - 0.45 * round * round) * flick;
    // Thin wires and folds in the paper, turning slowly.
    float rib = abs(fract(asin(clamp(q.x / max(wide, 0.05), -0.99, 0.99)) * 0.955 + 0.07 * t + seed) - 0.5);
    light *= 1.0 - 0.3 * smoothstep(0.07, 0.0, rib) - 0.16 * (vnoise(q * vec2(5.0, 9.0) + seed * 20.0) - 0.4);
    vec3 col = mix(vec3(0.80, 0.16, 0.03), vec3(1.0, 0.52, 0.13), sat(light * 1.25));
    col = mix(col, vec3(1.0, 0.88, 0.55), smoothstep(0.75, 1.5, light)) * (0.35 + 0.8 * light);
    // The open ring at the bottom, with the flame showing through.
    vec2 ring = (q - vec2(0.0, 0.99)) / vec2(0.5, 0.13);
    float hole = length(ring), open = smoothstep(1.0 + soft * 4.0, 1.0 - soft * 4.0, hole);
    vec3 inside = mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.95, 0.75), exp(-dot(ring, ring) * 3.0)) * (0.9 + 0.9 * exp(-dot(ring, ring) * 5.0)) * flick;
    col = mix(col, inside, open);
    col *= 1.0 - 0.7 * smoothstep(0.14 + soft * 3.0, 0.0, abs(hole - 1.0));
    float a = max(body, open);
    return vec4(col * a, a);
}

// One depth of lanterns, each in a cell of its own with room around it, so that none is ever cut off.
vec4 lanternfestival_layer(vec2 p, float t, float cell, float seed, float amount, float wind, float px) {
    float x = p.x / cell + hash(vec2(seed, 7.0)), col = floor(x);
    float h = hash(vec2(col, seed)), tall = 1.75;
    float y = p.y / (cell * tall) + t * (0.05 + 0.03 * h) + h * 31.0, row = floor(y);
    vec2 k = hash2(vec2(col + seed * 3.0, row)), m = hash2(vec2(col, row + seed * 5.0));
    if (k.x > amount) return vec4(0.0);
    vec2 f = vec2(fract(x) - 0.5, (fract(y) - 0.5) * tall);   // in cells, 0 in the middle
    float size = 0.2 + 0.09 * m.x, own = m.y * 6.2831853;
    vec2 at = vec2((k.y - 0.5) * 0.32 + 0.06 * wind * sin(t * 0.5 + own), (m.y - 0.5) * 0.6 + 0.02 * sin(t * 0.8 + own));
    float lean = 0.13 * wind * cos(t * 0.5 + own);
    vec2 q = f - at;
    q = vec2(q.x * cos(lean) - q.y * sin(lean), q.x * sin(lean) + q.y * cos(lean)) / size;
    vec4 one = vec4(0.0);
    if (abs(q.x) < 1.0 && abs(q.y) < 1.4) one = lanternfestival_lantern(q, m.x, t, clamp(px / (cell * size), 0.012, 0.3));
    // Its light in the air fades out before the edge of the cell.
    float room = smoothstep(0.5, 0.25, abs(f.x)) * smoothstep(0.5 * tall, 0.5 * tall - 0.3, abs(f.y));
    vec2 g = q - vec2(0.0, 0.3);
    one.rgb += (1.0 - one.a) * room * vec3(1.0, 0.36, 0.08) * 0.34 * exp(-length(g) * 1.35);
    return one;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float fit = min(iResolution.x, iResolution.y), t = iTime + 20.0, px = 1.2 / fit;
    vec2 p = vec2(fragCoord.x, iResolution.y - fragCoord.y) / fit;
    float tall = iResolution.y / fit, shore = tall * 0.86, wet = 0.0, deep = 0.0;
    // The lake shows the same sky upside down, broken up by ripples.
    if (p_lake && p.y > shore) {
        deep = (p.y - shore) / (tall - shore);
        float wave = vnoise(vec2(p.x * 7.0 + 0.3 * t, (p.y - shore) * 90.0 / (0.35 + deep) - 1.1 * t)) - 0.5;
        float fine = vnoise(vec2(p.x * 24.0 - 0.5 * t, (p.y - shore) * 210.0 / (0.4 + deep) + 1.7 * t)) - 0.5;
        p = vec2(p.x + (0.035 * wave + 0.018 * fine) * (0.25 + deep), shore - (p.y - shore) * 1.7 + 0.03 * wave * deep);
        wet = 1.0;
    }
    float high = sat(1.0 - p.y / shore);
    vec3 col = mix(vec3(0.20, 0.075, 0.12), vec3(0.018, 0.02, 0.065), smoothstep(0.0, 0.65, high));
    col += vec3(0.55, 0.2, 0.06) * p_warmth * 0.5 * exp(-high * 9.0);
    vec2 sky = p * 42.0, spot = floor(sky);
    float star = hash(spot);
    col += vec3(0.8, 0.85, 1.0) * step(0.965, star) * smoothstep(0.16, 0.0, length(fract(sky) - 0.5)) * high * (0.5 + 0.4 * sin(t * 2.0 + star * 900.0));
    float cloud = fbm(p * vec2(2.0, 4.0) + vec2(0.02 * t, 3.0));
    col += vec3(0.16, 0.06, 0.07) * p_warmth * smoothstep(0.45, 0.9, cloud) * (1.0 - 0.6 * high);

    // From the far ones, like sparks, to the few that pass close by.
    vec3 warm = mix(vec3(1.0, 0.8, 0.9), vec3(1.0, 0.93, 0.82), sat(p_warmth)) * (0.7 + 0.3 * p_warmth);
    for (int i = 0; i < 6; i++) {
        if (DETAIL < 2 && i == 1) continue;
        if (DETAIL < 1 && i == 3) continue;
        float fi = float(i), cell = 0.05 * pow(1.62, fi);
        float amount = (0.42 - 0.035 * fi) * p_lanterns;
        vec4 one = lanternfestival_layer(p, t * (1.35 - 0.05 * fi), cell, fi * 11.0 + 3.0, amount, p_wind, px * (i == 5 ? 4.0 : 1.0));
        float far = 0.5 + 0.5 * smoothstep(0.0, 3.0, fi);
        col = col * (1.0 - one.a) + one.rgb * warm * far;
    }
    if (p_lake) {
        // The far shore, with small lights of the people there.
        float ridge = shore - 0.02 - 0.05 * vnoise(vec2(p.x * 3.0, 4.0)) - 0.012 * vnoise(vec2(p.x * 26.0, 9.0));
        float land = smoothstep(ridge - px, ridge + px, p.y);
        vec2 town = vec2(p.x * 38.0, (p.y - shore + 0.012) * 70.0), house = hash2(vec2(floor(town.x), 2.0));
        vec2 to = vec2(fract(town.x) - 0.2 - 0.6 * house.x, town.y + 0.9 * house.y - 0.3);
        float lamp = step(0.35, hash(vec2(floor(town.x), 6.0))) * (0.25 + house.y) * exp(-dot(to, to) * 45.0);
        col = mix(col, vec3(0.022, 0.012, 0.022), land) + vec3(1.0, 0.55, 0.2) * lamp;
        float glint = pow(vnoise(vec2(p.x * 30.0, deep * 60.0 - t * 1.5)), 6.0);
        col = mix(col, col * vec3(0.62, 0.6, 0.72) + vec3(0.5, 0.2, 0.08) * glint * 0.35 * (1.0 - deep), wet);
    }
    fragColor = vec4(sat(col * (0.85 + 0.2 * uStrength)), 1.0);
}
