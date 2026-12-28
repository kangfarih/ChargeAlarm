void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    vec3 col = vec3(0.0);
    // Seven bursts, each on its own clock, each a new place and colour every round.
    for (int i = 0; i < 7; i++) {
        float k = float(i);
        float t = iTime * 0.55 + k * 0.157;
        float round = floor(t);
        float age = fract(t);
        vec2 seed = hash2(vec2(round + k * 17.0, k * 3.1));
        vec2 centre = vec2(0.15 + 0.7 * seed.x, (0.1 + 0.55 * seed.y) * tall);
        vec3 tint = 0.55 + 0.45 * cos(6.28 * (seed.x + seed.y) + vec3(0.0, 2.1, 4.2));
        float spread = 0.42 * (1.0 - sq(1.0 - age));
        vec2 rel = p - centre - vec2(0.0, 0.14 * age * age);    // the sparks sink as they fade
        float fade = 1.0 - age * age;
        col += tint * fade * 0.012 / (length(rel) + 0.05) * smoothstep(0.5, 0.0, length(rel));   // the glow of the burst
        for (int j = 0; j < 18; j++) {
            float a = float(j) * 0.349 + seed.x * 6.28;
            float reach = spread * (0.65 + 0.35 * hash(vec2(float(j), round + k)));
            vec2 spark = vec2(cos(a), sin(a)) * reach;
            float d = segDist(rel, spark * 0.6, spark);
            col += tint * fade * 0.006 / (d + 0.0025) * smoothstep(0.12, 0.0, d);
        }
    }
    col = sat(col);
    float lit = sat(max(col.r, max(col.g, col.b)) * uStrength);
    if (uLive > 0.5) {
        fragColor = vec4(sat(scr(uv) * 0.55 + col), 1.0); return;
    }
    fragColor = vec4(col / max(lit, 0.001), lit);
}
