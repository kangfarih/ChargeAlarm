void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y, p = uv * asp;
    float t = iTime;
    float level = 1.0 - (uPercent / 100.0) * 0.9 * smoothstep(0.0, 3.0, t) * uFade;
    float x = uv.x * max(asp.x, 1.0);
    float h = sin(x * 5.1 + t * 1.3) * 0.010 + sin(x * 9.7 - t * 1.9) * 0.006 + sin(x * 21.0 + t * 3.1) * 0.0025
            + (fbm(vec2(x * 3.0, t * 0.6)) - 0.5) * 0.02;
    float surf = level + h;
    float below = smoothstep(surf - 0.0015, surf + 0.0015, uv.y);
    float depth = sat((uv.y - surf) / max(0.05, 1.0 - surf));
    vec2 c1 = voronoi(p * 7.0 + vec2(t * 0.25, t * 0.15));
    vec2 c2 = voronoi(p * 11.0 - vec2(t * 0.2, -t * 0.1));
    vec2 w = vec2(fbm(p * 3.0 + t * 0.2), fbm(p * 3.0 - t * 0.17)) * 1.5;
    float r1 = 1.0 - abs(fbm(p * 6.0 + w + t * 0.15) * 2.0 - 1.0);
    float r2 = 1.0 - abs(fbm(p * 9.0 - w + vec2(3, 7) - t * 0.12) * 2.0 - 1.0);
    float caus = pow(max(0.0, r1), 10.0) * 0.8 + pow(max(0.0, r2), 12.0) * 0.6;
    caus *= (1.0 - depth * 0.7);
    vec3 tint = uKind < 0.5 ? vec3(0.1, 0.55, 0.6) : vec3(0.75, 0.45, 0.15);
    // Bubbles rising.
    vec2 g = vec2(p.x * 22.0, p.y * 22.0 + t * 3.0);
    vec2 cell = floor(g);
    float id = hash(cell + 11.0);
    float sway = sin(t * 3.5 + id * 6.28) * 0.12;
    vec2 f = fract(g) - 0.5 - vec2((hash2(cell).x - 0.5) * 0.3 + sway, 0);
    float r = (0.06 + 0.09 * hash(cell + 2.0)) * (1.0 + 0.08 * sin(t * 12.0 + id * 20.0));
    float on = step(0.88, hash(cell + 7.0));
    float dd = length(f);
    float bub = on * ((1.0 - smoothstep(r - 0.03, r, dd)) * 0.2
                    + (1.0 - smoothstep(0.0, 0.02, abs(dd - r))) * 0.7
                    + (1.0 - smoothstep(0.0, r * 0.35, length(f + vec2(r * 0.35, r * 0.4)))) * 0.8);
    float meniscus = exp(-abs(uv.y - surf) * 600.0);
    if (uLive > 0.5) {
        vec2 bend = vec2(cos(x * 9.7 - t * 1.9), sin(p.y * 12.0 + t * 1.5)) * 0.004
                  + vec2(c1.x - 0.5, c2.x - 0.5) * 0.006;
        vec3 base = scr(uv + bend * below);
        vec3 wet = mix(base, base * tint * 1.6, 0.35 + 0.4 * depth) * (1.0 - depth * 0.35) + caus * 0.25;
        vec3 c = mix(base, wet, below) + (bub * below + meniscus) * 0.8;
        fragColor = vec4(c, below + meniscus); return;
    }
    vec3 col = mix(tint * 1.3, tint * 0.5, depth) + caus * 0.35 + bub;
    float a = below * (0.3 + 0.3 * depth) + bub * below * 0.6 + meniscus * 0.8;
    fragColor = vec4(col + meniscus, a);
}
