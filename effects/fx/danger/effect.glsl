void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;
    float beat = sq(0.5 - 0.5 * cos(iTime * 5.0));
    float n = fbm(uv * 4.0 + vec2(0, iTime * 0.4));
    float e = edge(uv) + (n - 0.5) * 0.25;
    float glow = smoothstep(0.55 - 0.15 * beat, 1.05, e);
    vec3 col = mix(vec3(0.5, 0, 0), vec3(1, 0.15, 0.05), glow);
    float ang = atan(uv.y - 0.5, uv.x - 0.5);
    float sweep = pow(max(0.0, 0.5 + 0.5 * cos(ang - iTime * 3.0)), 8.0);
    float a = (glow * (0.45 + 0.45 * beat) + sweep * smoothstep(0.75, 1.1, e) * 0.5) * uStrength * 1.35;
    a *= 0.9 + 0.1 * sin(uv.y * iResolution.y * 1.5);
    if (uLive > 0.5) {
        float k = glow * 0.006 * (0.5 + beat);
        vec2 d = (uv - 0.5) * k;
        vec3 base = vec3(scr(uv + d).r, scr(uv).g, scr(uv - d).b);
        fragColor = vec4(mix(base, col + sweep * 0.3, sat(a)), max(glow, sat(a))); return;
    }
    fragColor = vec4(col + sweep * 0.3, a);
}
