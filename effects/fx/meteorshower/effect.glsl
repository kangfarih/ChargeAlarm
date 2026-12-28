// The height of a mountain ridge at x.
float meteorshowerRidge(float x, float seed) {
    return 0.6 * vnoise(vec2(x * 3.0 + seed, seed)) + 0.27 * vnoise(vec2(x * 8.0, seed + 2.0)) + 0.1 * vnoise(vec2(x * 24.0, seed + 5.0));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    float land = tall * 0.8;
    float above = sat((land - p.y) / land);
    vec3 col = mix(vec3(0.62, 0.2, 0.12), vec3(0.05, 0.02, 0.1), smoothstep(0.0, 0.6, above));
    vec2 sg = p * 30.0;
    vec2 cell = floor(sg);
    col += vec3(0.9, 0.85, 1.0) * step(0.965, hash(cell)) * smoothstep(0.28, 0.0, length(fract(sg) - 0.5)) * smoothstep(0.25, 0.6, above);
    // Smoke lit from below.
    float smoke = fbm(vec2(p.x * 2.4 - iTime * 0.06, p.y * 2.8 + iTime * 0.04));
    col = mix(col, vec3(0.32, 0.1, 0.1), smoothstep(0.45, 0.8, smoke) * 0.6 * smoothstep(0.85, 0.2, above));

    vec2 dir = normalize(vec2(-0.5, 1.0));
    vec2 side = vec2(dir.y, -dir.x);
    vec3 fire = vec3(0.0);
    float flash = 0.0, blast = 0.0;
    // Far ones are small and slow. Each falls, hits the ground and starts again elsewhere.
    for (int i = 0; i < 12; i++) {
        float k = float(i);
        float near = 0.3 + 0.7 * sq(fract(k * 0.382 + 0.2));
        float pace = 0.13 + 0.12 * near;
        float clock = iTime * pace + fract(k * 0.618);
        float n = floor(clock), f = fract(clock);
        vec2 hit = vec2(-0.25 + 1.2 * hash(vec2(n, k + 40.0)), land - 0.03 + 0.1 * near);
        float fall = sat(f / 0.72);
        vec2 at = hit - dir * (1.0 - fall) * (tall + 0.1);
        vec2 q = p - at;
        float along = -dot(q, dir);                          // distance behind the head
        float off = dot(q, side);
        float size = 0.009 + 0.026 * near;
        float reach = 0.25 + 0.65 * near;
        if (f < 0.72) {
            float wob = (vnoise(vec2(along * 22.0 - iTime * 9.0, k)) - 0.5) * size * 1.6 * sat(along * 8.0);
            float wide = size * (1.0 + along * 1.6) * (0.75 + 0.5 * vnoise(vec2(along * 16.0 - iTime * 12.0, k + 4.0)));
            float trail = exp(-sq((off + wob) / wide)) * smoothstep(0.0, size, along + size * 0.5) * exp(-along / reach * 3.0);
            float head = exp(-dot(q, q) / sq(size) * 0.9);
            float halo = exp(-length(q) / size * 0.5) * 0.35;
            vec3 heat = mix(vec3(0.85, 0.12, 0.02), vec3(1.0, 0.72, 0.25), sat(trail * 1.25 - along * 0.9));
            fire += heat * trail * (0.75 + 0.5 * near) + vec3(1.0, 0.95, 0.75) * head * 1.4 + vec3(1.0, 0.45, 0.12) * halo;
        } else {
            // The blast: a dome that swells and cools, and a flash over the whole sky.
            float g = (f - 0.72) / 0.28;
            float d = length((p - hit) * vec2(1.0, 1.25));
            float dome = (0.05 + 0.17 * near) * sqrt(g);
            float rough = 0.02 * near * (vnoise(p * 30.0 + n) - 0.5);
            float ball = smoothstep(dome, dome * 0.4, d + rough) * sq(1.0 - g);
            fire += mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.92, 0.65), sat(1.4 - g * 2.0 - d / max(dome, 0.01) * 0.5)) * ball * 1.5;
            blast += exp(-d * 5.0) * sq(1.0 - g) * near;
            flash += exp(-g * 9.0) * near;
        }
    }
    col += vec3(1.0, 0.5, 0.25) * (flash * 0.13 + blast * 0.4);

    // Two ridges: the far one hazy, the near one dark with a rim lit by the blasts.
    float h1 = land + 0.05 - 0.26 * meteorshowerRidge(p.x, 3.0);
    col = mix(col, mix(vec3(0.3, 0.09, 0.1), vec3(0.1, 0.03, 0.07), sat((p.y - h1) * 5.0)) + vec3(0.6, 0.25, 0.1) * blast * 0.5, smoothstep(h1 - 0.003, h1 + 0.003, p.y));
    col += fire * uStrength * 1.1;
    float h2 = land + 0.21 - 0.3 * meteorshowerRidge(p.x * 1.2 + 0.4, 8.0);
    float front = smoothstep(h2 - 0.003, h2 + 0.003, p.y);
    col = mix(col, vec3(0.035, 0.012, 0.03) + vec3(1.0, 0.45, 0.15) * (0.12 + blast) * exp(-max(p.y - h2, 0.0) * 60.0), front);

    // Embers in the air.
    vec2 e = vec2(p.x * 13.0 - iTime * 0.7 + 0.5 * sin(p.y * 4.0 + iTime), p.y * 11.0 + iTime * 0.8);
    vec2 ec = floor(e);
    float ember = step(0.85, hash(ec + 9.0)) * smoothstep(0.11, 0.0, length(fract(e) - 0.3 - 0.4 * hash2(ec)));
    col += vec3(1.0, 0.5, 0.15) * ember * (0.4 + 0.6 * uv.y);
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv + 0.004 * flash * vec2(sin(iTime * 60.0), cos(iTime * 51.0))) * 0.4, col, 0.82), 1.0); return; }
    fragColor = vec4(col, 0.9 + 0.08 * uStrength);
}
