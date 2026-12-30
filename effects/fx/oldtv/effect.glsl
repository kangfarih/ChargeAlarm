uniform float p_grain; // @label("Static") @range(0.0, 2.0) @default(1.0)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, px = uv * iResolution.xy;
    float t = iTime;
    float seed = fract(t * 7.123) * 100.0;
    float grain = hash(px + seed) * 0.6 + hash(floor(px / 2.0) + seed * 1.7) * 0.4;
    float lines = 0.75 + 0.25 * sin(px.y * 3.14159 * 0.5);
    float roll = fract(t * 0.15);
    float band = exp(-sq((uv.y - roll) * 7.0));
    float jitter = (vnoise(vec2(px.y * 0.05, t * 40.0)) - 0.5) * (0.6 + 6.0 * band);
    float flicker = 0.9 + 0.1 * vnoise(vec2(t * 25.0, 1.0));
    float vig = smoothstep(0.6, 1.2, edge(uv));
    if (uLive > 0.5) {
        vec2 cc = uv - 0.5;
        vec2 cuv = 0.5 + cc * (1.0 + dot(cc, cc) * 0.12) + vec2(jitter / iResolution.x, 0);
        vec2 o = vec2(1.5 / iResolution.x, 0);
        vec3 base = vec3(scr(cuv + o).r, scr(cuv).g, scr(cuv - o).b);
        base = mix(base, vec3(dot(base, vec3(0.3, 0.59, 0.11))), 0.45) * vec3(1.0, 0.96, 0.85);
        base = base * lines * flicker + (grain - 0.5) * 0.28 * p_grain + band * 0.08;
        float outside = step(1.0, max(abs(cuv.x - 0.5), abs(cuv.y - 0.5)) * 2.0);
        base = mix(base, vec3(0), max(vig * 0.85, outside));
        fragColor = vec4(base, 1.0); return;
    }
    vec3 col = mix(vec3(grain), vec3(0), vig);
    float a = (0.12 + 0.3 * grain * p_grain) * lines * flicker + band * 0.15;
    fragColor = vec4(col + band * 0.2, max(a, vig * 0.85) * uStrength);
}
