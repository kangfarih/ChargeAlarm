void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y, p = uv * asp;
    float t = iTime;
    // Two layers of domain-warped toxic gas rolling in from the edges.
    vec2 q = vec2(fbm(p * 1.6 + t * 0.06), fbm(p * 1.6 + vec2(5.2, 1.3) - t * 0.05));
    vec2 r = vec2(fbm(p * 1.6 + 4.0 * q + vec2(1.7, 9.2) + t * 0.12), fbm(p * 1.6 + 4.0 * q + vec2(8.3, 2.8) - t * 0.1));
    float gas = fbm(p * 1.6 + 4.0 * r);
    float e = edge(uv);
    float mask = smoothstep(0.35, 1.0, e + (gas - 0.5) * 0.7);
    vec3 col = mix(vec3(0.08, 0.3, 0.02), vec3(0.55, 1.0, 0.15), smoothstep(0.3, 0.85, gas));
    col = mix(col, vec3(0.85, 1.0, 0.3), sq(sq(gas)));
    // Soft glowing motes drifting upward.
    float motes = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 9.0 + float(l) * 7.0;
        vec2 g = p * sc + vec2(0, t * (0.35 + float(l) * 0.2) * sc * 0.1);
        vec2 c = floor(g), f = fract(g) - 0.5;
        vec2 o = (hash2(c) - 0.5) * 0.6;
        float alive = step(0.82, hash(c + 3.1));
        float tw = 0.5 + 0.5 * sin(t * 3.0 + hash(c) * 6.28);
        motes += alive * tw * exp(-dot(f - o, f - o) * 140.0);
    }
    motes *= smoothstep(0.3, 0.9, e);
    float pulse = 0.8 + 0.2 * sin(t * 2.0);
    float a = mask * 0.85 * pulse * uStrength;
    if (uLive > 0.5) {
        vec2 w = (vec2(fbm(p * 5.0 + t), fbm(p * 5.0 - t)) - 0.5) * 0.012 * mask;
        vec3 base = scr(uv + w);
        base = mix(base, base * vec3(0.7, 1.15, 0.6), mask);
        fragColor = vec4(mix(base, col, a * 0.8) + vec3(0.6, 1, 0.3) * motes, max(mask, motes)); return;
    }
    fragColor = vec4(col + vec3(0.6, 1, 0.3) * motes, a + motes);
}
