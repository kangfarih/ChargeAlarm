// A petal about 2 long, pointing along y, with a notch at its wide end.
float cherryblossomPetal(vec2 l) {
    float wide = 0.62 * sqrt(max(1.0 - l.y * l.y, 0.0)) * (0.8 + 0.3 * l.y);
    float body = smoothstep(0.07, -0.05, abs(l.x) - wide);
    float notch = 1.0 - 0.32 * smoothstep(0.24, 0.0, abs(l.x));
    return body * smoothstep(notch + 0.05, notch - 0.05, l.y) * smoothstep(-1.0, -0.88, l.y);
}
// A whole flower of radius 1. x: how much of it is here, y: how close to its middle.
vec2 cherryblossomFlower(vec2 l, float turn) {
    float r = length(l), k = 1.25664;
    float a = mod(atan(l.y, l.x) + turn + 20.0 * k, k) - 0.5 * k;
    float rim = 0.42 + 0.58 * sqrt(max(cos(a * 2.5), 0.0)) - 0.16 * exp(-sq(a * 11.0));
    return vec2(smoothstep(rim + 0.06, rim - 0.06, r), smoothstep(0.55, 0.0, r));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    vec3 col = mix(vec3(0.2, 0.1, 0.32), vec3(0.72, 0.3, 0.48), smoothstep(0.0, 0.7, uv.y));
    col = mix(col, vec3(1.0, 0.62, 0.6), smoothstep(0.6, 1.05, uv.y));
    // A low pale moon.
    float moon = length(p - vec2(0.76, 0.42));
    col += vec3(1.0, 0.8, 0.8) * (smoothstep(0.135, 0.13, moon) * 0.6 + 0.3 * exp(-max(moon - 0.13, 0.0) * 6.0));
    float cover = 0.88;

    // Branches reach in from the left and move a little in the wind.
    vec2 b = p + vec2(0.0, 0.012 * sin(iTime * 0.8 + p.x * 3.0) * p.x);
    float wood = segDist(b, vec2(-0.05, 0.36), vec2(0.28, 0.22)) - mix(0.022, 0.012, sat(b.x * 3.0));
    wood = min(wood, segDist(b, vec2(0.28, 0.22), vec2(0.62, 0.2)) - mix(0.012, 0.004, sat((b.x - 0.28) * 3.0)));
    wood = min(wood, segDist(b, vec2(0.2, 0.255), vec2(0.42, 0.38)) - 0.006);
    wood = min(wood, segDist(b, vec2(0.36, 0.215), vec2(0.5, 0.08)) - 0.005);
    col = mix(col, vec3(0.17, 0.06, 0.12), smoothstep(0.003, -0.003, wood));
    for (int i = 0; i < 20; i++) {
        float k = float(i);
        float way = fract(k * 0.618 + 0.05);
        vec2 at = mix(vec2(0.02, 0.33), vec2(0.62, 0.2), way);
        if (i > 9) at = mix(vec2(0.22, 0.26), vec2(0.43, 0.385), way);
        if (i > 14) at = mix(vec2(0.37, 0.2), vec2(0.5, 0.08), way);
        at += (hash2(vec2(k, 7.0)) - 0.5) * 0.09;
        float size = 0.034 + 0.024 * hash(vec2(k, 3.0));
        vec2 f = cherryblossomFlower((b - at) / size, k * 1.7);
        vec3 tint = mix(vec3(1.0, 0.68, 0.8), vec3(1.0, 0.9, 0.94), hash(vec2(k, 11.0)));
        tint = mix(tint, vec3(0.92, 0.25, 0.45), f.y * 0.75);
        col = mix(col, tint, f.x);
    }
    // Falling petals: small and slow far away, large and quick close by.
    for (int i = 0; i < 4; i++) {
        float k = float(i);
        float many = 10.0 - k * 2.2;
        vec2 g = vec2(p.x * many + k * 3.7 - iTime * (0.22 + 0.06 * k) + 0.35 * sin(p.y * 2.0 + iTime * 0.7 + k), p.y * many - iTime * (0.7 + 0.12 * k));
        vec2 cell = floor(g);
        vec2 h = hash2(cell + k * 17.0);
        float a = h.x * 6.28 + iTime * (0.6 + h.y);
        vec2 l = fract(g) - 0.5 - 0.3 * (h - 0.5) - 0.08 * vec2(sin(iTime * 1.3 + h.x * 9.0), 0.0);
        l = vec2(l.x * cos(a) - l.y * sin(a), l.x * sin(a) + l.y * cos(a)) / 0.2;
        float tumble = 0.35 + 0.65 * abs(cos(iTime * (0.9 + h.x) + h.y * 6.28));
        l.x /= tumble;
        float petal = cherryblossomPetal(l) * step(0.42, hash(cell + 31.0 + k));
        vec3 tint = mix(vec3(1.0, 0.56, 0.72), vec3(1.0, 0.88, 0.93), sat(0.5 + 0.5 * l.y)) * (0.72 + 0.28 * tumble);
        col = mix(col, tint, petal * (0.55 + 0.14 * k));
        cover = max(cover, petal);
    }
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv), col, 0.7 + 0.25 * uStrength), 1.0); return; }
    fragColor = vec4(col, cover * (0.7 + 0.3 * uStrength));
}
