void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    float ground = tall * 0.87;
    float up = sat((ground - p.y) / ground);                 // 0 at the ground, 1 at the top
    // Lightning somewhere inside the clouds.
    float beat = floor(iTime * 0.9);
    float flash = step(0.55, hash(vec2(beat, 8.0))) * exp(-fract(iTime * 0.9) * 5.0) * (0.7 + 0.3 * sin(iTime * 70.0));
    float flashAt = 0.15 + 0.7 * hash(vec2(beat, 3.0));

    vec3 col = mix(vec3(0.42, 0.5, 0.38), vec3(0.1, 0.15, 0.18), smoothstep(0.0, 0.75, up));
    vec2 c = vec2(p.x * 1.6 + iTime * 0.12, p.y * 3.2);
    float cloud = fbm(c + 1.3 * fbm(c * 1.4 - iTime * 0.1));
    float deck = smoothstep(0.42, 0.9, up + 0.55 * (cloud - 0.45));
    vec3 cloudCol = mix(vec3(0.05, 0.07, 0.09), vec3(0.34, 0.4, 0.4), smoothstep(0.25, 0.75, cloud));
    cloudCol += vec3(0.75, 0.85, 1.0) * flash * exp(-sq((p.x - flashAt) * 3.2)) * (0.3 + cloud);
    col = mix(col, cloudCol, deck);
    col += vec3(0.25, 0.3, 0.34) * flash * 0.5;

    // The funnel: narrow at the ground, opening into the clouds, and bending as it wanders.
    float mid = 0.5 + 0.13 * sin(iTime * 0.35) * (1.0 - up) + 0.06 * sin(up * 6.0 - iTime * 1.3) * (1.0 - 0.6 * up);
    float wide = 0.035 + 0.1 * up + 0.42 * up * up * up;
    float x = (p.x - mid) / wide;
    float ragged = 0.16 * (vnoise(vec2(p.y * 9.0 + iTime * 2.0, step(0.0, x) * 7.0 + iTime * 1.5)) - 0.5);
    float inside = smoothstep(1.06, 0.82, abs(x) + ragged);
    float around = asin(clamp(x, -0.99, 0.99));
    float twist = fbm(vec2(around * 1.5 - iTime * 3.4 + up * 4.0, up * 13.0 - around * 1.2));
    vec3 funnel = mix(vec3(0.07, 0.08, 0.09), vec3(0.56, 0.58, 0.52), smoothstep(0.25, 0.75, twist));
    funnel *= 0.55 + 0.6 * sqrt(max(1.0 - x * x, 0.0)) - 0.22 * x;
    funnel += vec3(0.4, 0.46, 0.55) * flash * 0.6;
    float body = inside * step(p.y, ground) * smoothstep(1.0, 0.72, up);
    col = mix(col, funnel, body * 0.96);

    // Fields, and the dust thrown up where the funnel touches.
    float field = smoothstep(ground - 0.004, ground + 0.004, p.y + 0.012 * vnoise(vec2(p.x * 22.0, 1.0)));
    col = mix(col, mix(vec3(0.11, 0.13, 0.07), vec3(0.03, 0.04, 0.03), sat((p.y - ground) * 4.0)), field);
    vec2 q = vec2((p.x - mid) / 0.3, (p.y - ground) / 0.15);
    float dust = exp(-dot(q, q) * 1.5) * (0.3 + 1.2 * fbm(vec2(p.x * 7.0 - iTime * 1.6, p.y * 9.0 + iTime)));
    col = mix(col, vec3(0.42, 0.36, 0.27), sat(dust * 1.25));

    // Planks and leaves carried around it. The ones behind are hidden by the funnel.
    for (int i = 0; i < 22; i++) {
        float k = float(i);
        vec2 h = hash2(vec2(k, 5.0));
        float high = fract(h.x + iTime * 0.045 * (0.5 + h.y));
        float lift = high * 0.62;
        float a = iTime * (3.2 - 1.6 * high) + h.y * 6.28;
        float m = 0.5 + 0.13 * sin(iTime * 0.35) * (1.0 - lift) + 0.06 * sin(lift * 6.0 - iTime * 1.3) * (1.0 - 0.6 * lift);
        float w = 0.035 + 0.1 * lift + 0.42 * lift * lift * lift;
        vec2 at = vec2(m + cos(a) * (w * 1.25 + 0.05 + 0.06 * h.y), ground * (1.0 - lift) + 0.03 * sin(a) - 0.01);
        vec2 l = p - at;
        float turn = iTime * (3.0 + 4.0 * h.x) + k;
        l = vec2(l.x * cos(turn) - l.y * sin(turn), l.x * sin(turn) + l.y * cos(turn));
        float size = 0.005 + 0.008 * h.y;
        float bit = smoothstep(0.003, 0.0, max(abs(l.x) - size, abs(l.y) - size * 0.4)) * smoothstep(0.0, 0.08, high) * smoothstep(1.0, 0.85, high);
        bit *= sin(a) > 0.0 ? 1.0 : 1.0 - body;
        col = mix(col, vec3(0.06, 0.05, 0.04), bit);
    }
    // Rain driven sideways.
    vec2 r = vec2(p.x * 42.0 + p.y * 13.0, p.y * 3.0 - iTime * 5.0);
    float drop = step(0.8, hash(floor(r))) * smoothstep(0.12, 0.0, abs(fract(r.x) - 0.5)) * smoothstep(0.0, 0.5, fract(r.y));
    col += vec3(0.5, 0.58, 0.6) * drop * 0.16;
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv + vec2((mid - uv.x) * 0.12 * up, 0.0)) * 0.4, col, 0.8 + 0.2 * uStrength), 1.0); return; }
    fragColor = vec4(col, 0.78 + 0.2 * uStrength);
}
