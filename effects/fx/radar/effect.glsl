void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x - 0.5, (uv.y - 0.5) * tall);
    float r = length(p) / 0.46;
    vec3 green = uKind > 0.5 ? vec3(1.0, 0.62, 0.18) : vec3(0.25, 1.0, 0.45);
    vec3 col = green * 0.05 + vec3(0.0, 0.012, 0.012);
    float px = 1.4 / iResolution.x;
    // A faint map grid over the whole screen.
    vec2 g = abs(fract(p * 8.0 + 0.5) - 0.5) / 8.0;
    float lines = 0.14 * smoothstep(px * 1.5, 0.0, min(g.x, g.y));
    // Coast lines, as contours of a slow noise.
    float land = fbm(p * 2.6 + vec2(7.3, 2.1));
    float coast = smoothstep(0.012, 0.0, abs(land - 0.52)) * 0.45;
    col += green * 0.055 * smoothstep(0.52, 0.54, land);
    float inside = smoothstep(1.0, 0.99, r);

    // The sweep turns clockwise; what it passed stays lit for a while.
    float turn = 6.28318;
    float sweep = iTime * 1.7;
    float a = atan(p.y, p.x);
    float since = mod(sweep - a, turn) / turn;               // 0 right at the arm
    float glow = exp(-since * 5.5) * inside;
    float arm = smoothstep(0.012, 0.0, since * r) * inside;
    col += green * (glow * 0.5 + arm * 0.85);
    col += green * (lines + coast * (0.35 + 1.3 * glow));

    // Range rings, the cross and the marks on the rim.
    float rings = 0.0;
    for (int i = 1; i < 4; i++) rings += smoothstep(px * 4.0, 0.0, abs(r - float(i) / 3.0)) * (i == 3 ? 0.9 : 0.35);
    float cross1 = smoothstep(px * 1.6, 0.0, min(abs(p.x), abs(p.y))) * inside * 0.3;
    float tick = abs(fract(a / turn * 72.0 + 0.5) - 0.5);
    float major = abs(fract(a / turn * 12.0 + 0.5) - 0.5);
    float marks = smoothstep(0.12, 0.05, tick) * step(1.02, r) * step(r, major < 0.05 ? 1.09 : 1.05) * 0.8;
    col += green * (rings + cross1 + marks);

    // Contacts: bright when the arm passes, then fading. The last two are closing in.
    for (int i = 0; i < 8; i++) {
        float k = float(i);
        vec2 h = hash2(vec2(k, 14.0));
        bool closing = i > 5;
        float dir = h.x * turn + 0.05 * iTime * (h.y - 0.5);
        float far = closing ? 0.98 - 0.72 * fract(iTime * 0.045 + 0.5 * k) : 0.35 + 0.55 * h.y;
        vec2 at = vec2(cos(dir), sin(dir)) * far * 0.46;
        float seen = exp(-mod(sweep - dir, turn) / turn * 2.6);
        float d = length(p - at);
        float dot1 = 1.3 * smoothstep(0.017, 0.01, d) + 0.7 * exp(-d * 38.0);
        vec3 tint = closing ? vec3(1.0, 0.22, 0.15) : green + 0.25;
        col += tint * dot1 * (closing ? 0.35 + 0.65 * seen : 0.12 + 0.88 * seen);
        if (closing) {
            vec2 q = abs(p - at);                            // a target box around it
            float box = max(q.x, q.y);
            float frame = smoothstep(0.004, 0.001, abs(box - 0.034)) * step(0.016, min(q.x, q.y));
            col += tint * frame * (0.75 + 0.45 * step(0.0, sin(iTime * 9.0)));
        }
    }
    // The edges pulse while the alarm goes on.
    col += vec3(1.0, 0.15, 0.1) * smoothstep(0.8, 1.35, edge(uv)) * (0.25 + 0.25 * sin(iTime * 4.0)) * uStrength;
    col *= 0.93 + 0.07 * sin(uv.y * iResolution.y * 1.2);
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(dot(scr(uv), vec3(0.3, 0.6, 0.1)) * green * 0.3, col, 0.72), 1.0); return; }
    fragColor = vec4(col, 0.94);
}
