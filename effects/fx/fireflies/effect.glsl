uniform float p_glow; // @label("Glow") @range(0.4, 1.6) @default(1.0)
// Blades of grass. up is the height above the ground. Returns how much of a blade is here.
float firefliesGrass(float x, float up, float many, float high, float sway) {
    float bent = (x + sway * up * up) * many;
    float id = floor(bent);
    float h = high * (0.45 + 0.55 * hash(vec2(id, many)));
    float wide = 0.5 * sqrt(sat(1.0 - up / h));
    return smoothstep(wide, wide - 0.14, abs(fract(bent) - 0.5)) * step(up, h);
}
// Trunks with a slightly uneven outline.
float firefliesTrees(vec2 p, float many, float seed) {
    float x = p.x * many + seed + 0.12 * vnoise(vec2(p.y * 3.0, seed));
    float id = floor(x);
    float wide = 0.09 + 0.13 * hash(vec2(id, seed));
    float at = 0.5 + 0.4 * (hash(vec2(id, seed + 4.0)) - 0.5);
    return smoothstep(wide + 0.02, wide - 0.02, abs(fract(x) - at)) * step(0.25, hash(vec2(id, seed + 9.0)));
}
vec4 fireflies() {
    float tall = uSize.y / uSize.x;
    vec2 p = vec2(vUv.x, vUv.y * tall);
    // Mist between the trees, brighter low down.
    float mist = fbm(vec2(p.x * 2.0 + uTime * 0.05, p.y * 2.6));
    vec3 col = mix(vec3(0.03, 0.1, 0.2), vec3(0.1, 0.42, 0.38), smoothstep(0.05, 0.85, vUv.y) * (0.45 + 0.9 * mist));
    col = mix(col, vec3(0.03, 0.12, 0.14), firefliesTrees(p, 7.0, 2.0) * 0.75);
    col = mix(col, vec3(0.015, 0.06, 0.08), firefliesTrees(p, 4.0, 5.0) * 0.9);
    // Leaves close the view at the top.
    float leaves = smoothstep(0.5, 0.58, fbm(p * 7.0 + 0.03 * sin(uTime * 0.6)) + 0.55 - vUv.y * 3.4);
    col = mix(col, vec3(0.005, 0.03, 0.045), leaves);

    float sum = 0.0;
    vec3 light = vec3(0.0);
    for (int i = 0; i < 30; i++) {
        float k = float(i);
        vec2 h = hash2(vec2(k, 2.0));
        float near = 0.4 + 0.6 * fract(k * 0.382);
        vec2 at = vec2(h.x, (0.16 + 0.76 * h.y) * tall);
        at += vec2(sin(uTime * 0.31 * (0.6 + h.y) + k), cos(uTime * 0.27 * (0.6 + h.x) + k * 2.0)) * 0.13;
        at += vec2(sin(uTime * 1.1 + k * 3.0), cos(uTime * 0.9 + k * 5.0)) * 0.018;
        float blink = smoothstep(-0.35, 0.6, sin(uTime * (0.8 + 0.7 * h.x) + k * 2.4));
        float d = length(p - at) / near;
        float lit = blink * (exp(-d * d * 5000.0) * 1.7 + exp(-d * 20.0) * 0.75 + exp(-d * 6.0) * 0.13);
        light += mix(vec3(0.72, 1.0, 0.25), vec3(1.0, 0.85, 0.3), h.y) * lit;
        sum += blink * exp(-d * 5.0);
    }
    light *= p_glow * uStrength;
    col += light;

    // Grass in front, lit by the fireflies near it.
    float up = tall - p.y;
    float sway = 0.35 * sin(uTime * 0.9 + p.x * 3.0) + 0.15 * sin(uTime * 2.1 + p.x * 9.0);
    float back = firefliesGrass(p.x, up, 34.0, 0.42, sway * 0.7);
    float front = firefliesGrass(p.x + 0.37, up, 21.0, 0.3, sway);
    col = mix(col, vec3(0.02, 0.11, 0.09) + vec3(0.16, 0.24, 0.05) * sat(sum * 0.22), back * 0.9);
    col = mix(col, vec3(0.005, 0.045, 0.04) + vec3(0.09, 0.14, 0.03) * sat(sum * 0.18), front);
    col += light * 0.5 * max(back, front);
    col = sat(col);
    if (uLive > 0.5) return liveOut(mix(scr(vUv) * 0.35, col, 0.88), 1.0);
    return paint(col, 0.94);
}
