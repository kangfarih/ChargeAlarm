uniform float p_height; // @label("Flame height") @range(0.5, 1.5) @default(1.0)
// How hot the fire is at x, up above its base. Tongues narrow and break off as they climb.
float spiritflamesFire(float x, float up, float t, float seed) {
    float bend = 0.22 * (fbm(vec2(x * 2.2 + seed, up * 2.0 - t * 1.1)) - 0.5) * (0.3 + up * 2.0);
    float n = fbm(vec2((x + bend) * 5.0 + seed, up * 2.7 - t * 1.7));
    float tongues = 0.5 + 0.5 * vnoise(vec2(x * 4.5 + seed * 3.0, t * 0.5));
    return n * 1.25 + 0.42 * tongues - up * 1.55 + 0.02;
}
vec4 spiritflames() {
    float tall = uSize.y / uSize.x;
    vec2 p = vec2(vUv.x, vUv.y * tall);
    float up = (tall - p.y) / p_height;
    float back = spiritflamesFire(p.x, up * 0.72, uTime * 0.8, 4.0);
    float front = spiritflamesFire(p.x, up, uTime, 11.0);
    float far = smoothstep(0.25, 0.75, back), fire = smoothstep(0.3, 0.8, front);
    float core = smoothstep(0.62, 1.15, front);

    vec3 col = mix(vec3(0.02, 0.01, 0.08), vec3(0.03, 0.09, 0.17), smoothstep(0.2, 1.0, vUv.y));
    col += vec3(0.26, 0.08, 0.6) * far * 0.8;
    col = mix(col, mix(vec3(0.05, 0.25, 0.75), vec3(0.1, 0.95, 0.85), smoothstep(0.35, 0.85, front)), fire * 0.92);
    col = mix(col, vec3(0.88, 1.0, 0.95), core * 0.85);
    float cover = max(max(far * 0.9, fire), 0.9);

    // Spirits: a round head with two dark eyes and a tail that waves behind it as it rises.
    for (int i = 0; i < 6; i++) {
        float k = float(i);
        float seed = hash(vec2(k, 6.0));
        float size = 0.035 + 0.03 * seed;
        float path = tall * 1.05;
        float way = mod(uTime * (0.1 + 0.07 * seed) + k * 0.618 * path, path);
        float y = tall * 0.92 - way;
        float x = 0.5 + 0.42 * sin(k * 2.4 + 0.5) + 0.06 * sin(uTime * 0.9 + k * 2.0);
        vec2 l = (p - vec2(x, y)) / size;
        float tail = max(l.y, 0.0);
        l.x += sin(tail * 1.5 - uTime * 4.0 + k) * 0.16 * tail;
        float wide = 1.0 - sat(tail / 4.6);
        float d = l.y < 0.0 ? length(l) : abs(l.x) / max(wide, 0.02);
        float body = smoothstep(1.0, 0.72, d) * step(l.y, 4.6);
        float halo = exp(-max(length(l * vec2(1.0, 0.55) - vec2(0.0, 0.5)) - 0.8, 0.0) * 1.7) * 0.42;
        float eyes = smoothstep(0.2, 0.12, length((vec2(abs(l.x), l.y) - vec2(0.36, -0.12)) * vec2(1.0, 0.62)));
        float show = smoothstep(0.0, 0.2, way) * smoothstep(path, path * 0.72, way);
        vec3 tint = mix(vec3(0.35, 1.0, 0.92), vec3(0.62, 0.6, 1.0), fract(k * 0.5));
        float lit = (body * (0.85 - 0.12 * tail) + halo * (1.0 - body)) * show;
        col += tint * lit * (0.6 + 0.4 * uStrength);
        col = mix(col, vec3(0.02, 0.05, 0.16), eyes * body * show * 0.9);
        cover = max(cover, lit);
    }
    // Sparks.
    vec2 g = vec2(p.x * 15.0 + 0.6 * sin(p.y * 5.0 + uTime), p.y * 9.0 + uTime * 2.2);
    vec2 cell = floor(g);
    float spark = step(0.86, hash(cell)) * smoothstep(0.13, 0.0, length((fract(g) - 0.3 - 0.4 * hash2(cell + 3.0)) * vec2(1.0, 0.7)));
    spark *= smoothstep(0.15, 0.8, vUv.y);
    col = sat(col + vec3(0.5, 1.0, 0.95) * spark);
    if (uLive > 0.5) return liveOut(mix(scr(vUv + vec2(0.012 * (vnoise(vec2(p.x * 8.0, p.y * 8.0 + uTime * 3.0)) - 0.5), 0.0)) * 0.45, col, sat(cover)), 1.0);
    return paint(col, max(cover, spark) * (0.9 + 0.1 * uStrength));
}
