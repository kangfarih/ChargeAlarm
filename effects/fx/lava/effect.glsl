vec4 lava() {
    float tall = uSize.y / uSize.x;
    vec2 p = vec2(vUv.x, vUv.y * tall);
    // Plates of rock that creep and shift over each other.
    vec2 q = p * 4.2 + vec2(uTime * 0.05, -uTime * 0.11);
    q += 0.55 * vec2(fbm(p * 3.0 + uTime * 0.06), fbm(p * 3.0 + 9.0 - uTime * 0.05));
    vec2 big = voronoi(q);
    vec2 small = voronoi(q * 2.7 + 4.0);
    float gap = big.y - big.x;

    // Heat wells up in places and opens the cracks there.
    float well = fbm(p * 1.7 + vec2(3.0, uTime * 0.13));
    float beat = 0.85 + 0.15 * sin(uTime * 1.7 + well * 9.0);
    float hot = sat((well - 0.28) * 2.4 + 0.45 * smoothstep(0.35, 1.0, edge(vUv))) * beat * p_heat;
    float width = 0.04 + 0.2 * hot;
    float melt = smoothstep(width, width * 0.25, gap);
    float thin = smoothstep(0.09, 0.0, small.y - small.x) * hot * 0.6;
    float warm = exp(-gap * 5.0) * hot;                                // the rock glows next to a crack
    float heat = sat(max(melt * (0.45 + 0.75 * hot), thin) + warm * 0.35);

    vec3 glow = mix(vec3(0.55, 0.03, 0.0), vec3(1.0, 0.36, 0.03), smoothstep(0.1, 0.6, heat));
    glow = mix(glow, vec3(1.0, 0.86, 0.4), smoothstep(0.65, 1.0, heat) * (0.6 + 0.4 * vnoise(q * 5.0 - uTime * 0.6)));

    // Sparks that rise and die.
    float spark = 0.0;
    for (int i = 0; i < 14; i++) {
        float k = float(i);
        float life = fract(uTime * (0.12 + 0.12 * hash(vec2(k, 1.0))) + hash(vec2(k, 2.0)));
        vec2 at = vec2(hash(vec2(k, 3.0)) + 0.05 * sin(life * 9.0 + k), (1.05 - life * (0.6 + 0.5 * hash(vec2(k, 4.0)))) * tall);
        spark += exp(-length(p - at) * 170.0) * (1.0 - life) * 1.6 + 0.12 * exp(-length(p - at) * 30.0) * (1.0 - life);
    }
    float rough = fbm(q * 4.0);
    vec3 rock = vec3(0.085, 0.07, 0.07) * (0.45 + 1.1 * rough) + vec3(0.03) * smoothstep(0.1, 0.5, gap);
    float lit = sat((heat + spark) * (0.55 + 0.45 * uStrength));
    glow = mix(glow, vec3(1.0, 0.75, 0.35), sat(spark));
    if (uLive > 0.5) {
        vec2 shimmer = vec2(sin(p.y * 40.0 - uTime * 5.0), 0.0) * 0.004;
        vec3 back = mix(rock, scr(vUv + shimmer) * 0.25, 0.3);
        return liveOut(mix(back, glow, lit), 1.0);
    }
    float cover = 0.82 * smoothstep(0.3, 0.75, edge(vUv));
    float a = sat(lit * (0.35 + 0.65 * smoothstep(0.1, 0.6, edge(vUv))) + cover);
    return paint(mix(rock, glow, lit), a);
}
