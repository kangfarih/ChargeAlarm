uniform float p_corona; // @label("Corona") @range(0.0, 2.0) @default(1.0)
uniform float p_size; // @label("Size") @range(0.7, 1.4) @default(1.0)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    vec2 p = (uv - vec2(0.5, 0.44)) * vec2(aspect, 1.0);
    float r = length(p);
    float R = 0.30 * p_size;

    // Deep-space backdrop with a faint violet haze that drifts.
    float haze1 = fbm(uv * vec2(2.5, 4.0) + vec2(0.0, iTime * 0.02));
    float haze2 = fbm(uv * vec2(4.0, 6.5) - vec2(iTime * 0.015, 0.0));
    vec3 bg = mix(vec3(0.015, 0.02, 0.05), vec3(0.05, 0.03, 0.10), uv.y);
    bg += vec3(0.16, 0.07, 0.30) * pow(haze1, 2.0) * 0.7;
    bg += vec3(0.02, 0.08, 0.14) * pow(haze2, 2.0) * 0.8;

    // Twinkling stars, kept away from the disc.
    vec2 grid = vec2(90.0, 180.0);
    vec2 cell = floor(uv * grid);
    vec2 starC = 0.2 + 0.6 * hash2(cell);
    float sd = length(fract(uv * grid) - starC);
    float sh = hash(cell + 17.0);
    float star = (1.0 - smoothstep(0.0, 0.10, sd)) * step(0.82, sh);
    star *= 0.55 + 0.45 * sin(iTime * (1.5 + sh * 3.0) + sh * 40.0);
    star *= smoothstep(R * 1.05, R * 1.8, r);

    // Corona: domain-warped noise stretched around the disc, falling off with distance.
    float ang = 0.05 * iTime;
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 dir = p / max(r, 0.04);
    vec2 sp = rot * (dir * 1.6 + p * 2.2) + vec2(0.0, -iTime * 0.12);
    float warp = fbm(sp * 1.5 + vec2(iTime * 0.05, 0.0));
    float flame = fbm(sp * 2.6 + warp * 1.8 + vec2(0.0, iTime * 0.2));
    float rays = pow(sat(flame * 1.25 - 0.20), 2.0);
    float fall = exp(-max(r - R, 0.0) * 3.2 / max(p_corona, 0.08));
    float corona = rays * fall * smoothstep(R - 0.01, R + 0.03, r) * p_corona;
    float rim = (1.0 - smoothstep(0.0, 0.03, abs(r - R))) * (0.55 + 0.75 * rays);

    vec3 coronaCol = mix(vec3(1.0, 0.82, 0.50), vec3(1.0, 0.42, 0.10), sat((r - R) * 3.0));
    coronaCol = mix(coronaCol, vec3(0.65, 0.12, 0.30), sat((r - R - 0.22) * 3.0));

    vec3 col = bg + vec3(0.85, 0.9, 1.0) * star * 0.9;
    col += coronaCol * corona * 2.2;
    col += vec3(1.0, 0.88, 0.62) * rim * 1.6;

    float disc = 1.0 - smoothstep(R - 0.012, R + 0.004, r);
    col = mix(col, vec3(0.008, 0.01, 0.025), disc);

    if (uLive > 0.5) {
        float k = sat(disc + corona * 1.0 + rim * 0.8 + star * 0.6 + pow(haze1, 2.0) * 0.4);
        vec3 base = mix(scr(uv), col, k);
        base += coronaCol * corona * 0.12 * (1.0 - disc);
        fragColor = vec4(base, 1.0); return;
    }
    float a = sat(disc + corona * 1.5 + rim + star * 0.8 + pow(haze1, 2.0) * 0.25);
    fragColor = vec4(col, a);
}
