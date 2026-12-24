const float p_rain_speed = 1.0;
const float p_rain_intensity = 1.0;
vec4 rain() {
    float tall = uSize.y / uSize.x;
    vec2 uv = vUv;
    vec2 bend = vec2(0.0);
    float water = 0.0;
    float shine = 0.0;
    // Two sizes of drops running down the glass, each leaving a thinning trail.
    for (int i = 0; i < 2; i++) {
        float k = float(i);
        vec2 grid = vec2(7.0 + k * 6.0, (7.0 + k * 6.0) * tall * 0.4);
        vec2 q = uv * grid;
        float column = floor(q.x);
        float speed = 0.25 + 0.5 * hash(vec2(column, k));
        q.y -= (uTime * p_rain_speed) * speed * (1.0 + k * 0.5);
        vec2 cell = floor(q);
        vec2 f = fract(q) - 0.5;
        float here = step(0.45, hash(cell + k * 9.0));
        float wobble = (hash(cell * 1.7) - 0.5) * 0.45;
        vec2 rel = vec2(f.x - wobble, (f.y - 0.22) * 2.5);   // a cell is 2.5 times taller than wide
        float drop = smoothstep(0.24, 0.14, length(rel * vec2(1.0, 0.75))) * here;
        float trail = smoothstep(0.07, 0.01, abs(f.x - wobble)) * smoothstep(-0.5, 0.2, f.y) * step(f.y, 0.22) * here;
        water = max(water, max(drop, trail * 0.45));
        bend += rel * drop * 0.09;
        shine += drop * smoothstep(0.16, 0.0, length(rel - vec2(-0.05, -0.08)));
    }
    float mist = fbm(uv * vec2(5.0, 9.0) + (uTime * p_rain_speed) * 0.05) * smoothstep(0.3, 1.0, edge(uv));
    if (uLive > 0.5) {
        vec3 glass = mix(blurScr(uv, 0.006) * vec3(0.75, 0.83, 0.95), scr(uv - bend), sat(water * 1.4));
        glass += vec3(shine * 0.8 + water * 0.08 + mist * 0.12);
        return (liveOut(sat(glass), 1.0) * p_rain_intensity);
    }
    vec3 tint = mix(vec3(0.45, 0.62, 0.85), vec3(1.0), sat(shine));
    return (paint(tint, sat(water * 0.75 + shine + mist * 0.45) * uStrength) * p_rain_intensity);
}
