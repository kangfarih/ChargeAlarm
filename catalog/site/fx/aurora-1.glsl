const float p_aurora_speed = 1.0;
const float p_aurora_intensity = 1.0;
vec4 aurora() {
    vec2 uv = vUv;
    vec3 col = vec3(0.0);
    float glow = 0.0;
    // Three curtains of light that hang from the top and sway at their own pace.
    for (int i = 0; i < 3; i++) {
        float k = float(i);
        float sway = fbm(vec2(uv.x * 2.2 + k * 3.7, (uTime * p_aurora_speed) * 0.18 + k)) - 0.5;
        float hem = 0.34 + k * 0.17 + sway * 0.42;       // the lower edge of the curtain
        float below = smoothstep(hem + 0.05, hem - 0.02, uv.y);
        float fall = exp(-max(hem - uv.y, 0.0) * (5.0 - k));
        float rays = 0.55 + 0.45 * vnoise(vec2(uv.x * 38.0 + sway * 9.0, (uTime * p_aurora_speed) * 0.7 + k * 5.0));
        float band = below * fall * rays;
        vec3 tint = mix(vec3(0.1, 1.0, 0.6), vec3(0.45, 0.35, 1.0), sat(k * 0.5 + (hem - uv.y) * 1.6));
        col += tint * band;
        glow += band;
    }
    // A few slow stars.
    vec2 cell = floor(uv * vec2(34.0, 70.0));
    float star = step(0.985, hash(cell)) * smoothstep(0.35, 0.0, length(fract(uv * vec2(34.0, 70.0)) - 0.5));
    star *= 0.5 + 0.5 * sin((uTime * p_aurora_speed) * 2.0 + hash(cell + 3.0) * 6.28);
    col += vec3(star);
    float a = sat((glow * 0.95 + star) * uStrength);
    vec3 light = col / max(glow + star, 0.001);
    if (uLive > 0.5) {
        return (liveOut(scr(uv) * (1.0 - 0.35 * a) + light * a, 1.0) * p_aurora_intensity);
    }
    return (paint(light, a) * p_aurora_intensity);
}
