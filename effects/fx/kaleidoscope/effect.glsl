uniform float p_detail; // @label("Detail") @range(0.6, 1.5) @default(1.0)
vec3 kaleidoscopeTint(float v) {
    return 0.5 + 0.5 * cos(6.28318 * (v + vec3(0.0, 0.36, 0.62)));
}
// Mirrors p into one wedge of a circle cut into `parts`.
vec2 kaleidoscopeFold(vec2 p, float parts, float turn) {
    float k = 6.28318 / parts;
    float a = mod(atan(p.y, p.x) + turn + 20.0 * k, k);
    a = abs(a - 0.5 * k);
    return length(p) * vec2(cos(a), sin(a));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x - 0.5, (uv.y - 0.5) * tall);
    float r = length(p);
    float t = iTime * 0.16;
    vec2 q = kaleidoscopeFold(p, 12.0, iTime * 0.05) * 2.3 * p_detail;
    q.x = 1.15 - abs(q.x - 1.15);                            // mirrored once more, to fill the corners
    vec3 col = vec3(0.03, 0.01, 0.08);
    float lines = 0.0;
    // Glass pieces: fold, shift and turn a few times. Each layer lays its own coloured shapes over the last.
    vec2 z = q + vec2(0.35 * sin(t * 1.3), 0.3 * cos(t));
    for (int i = 0; i < 5; i++) {
        float k = float(i);
        z = abs(z) - vec2(0.5 + 0.14 * sin(t * 1.7 + k), 0.36 + 0.14 * cos(t * 1.1 + k * 2.0));
        float a = 0.7 + 0.4 * sin(t + k * 1.4);
        z = vec2(z.x * cos(a) - z.y * sin(a), z.x * sin(a) + z.y * cos(a)) * 1.12;
        float gem = max(abs(z.x) * 0.87 + abs(z.y) * 0.5, abs(z.y)) - 0.27 - 0.05 * sin(t * 2.0 + k);
        float disc = length(z - vec2(0.5, 0.1)) - 0.17;
        float d = min(gem, disc);
        vec3 tint = kaleidoscopeTint(0.21 * k + 0.09 * iTime + 0.2 * sin(3.0 * z.x));
        tint = tint * tint * (0.55 + 0.9 * sat(-d * 4.0) + 0.25 * z.y);
        col = mix(col, tint, smoothstep(0.012, -0.012, d) * 0.82);
        lines = max(lines * (1.0 - 0.7 * smoothstep(0.012, -0.012, d)), exp(-abs(d) * 75.0));
    }
    col += vec3(1.0, 0.86, 0.6) * lines * 0.6;
    // Light passing over the glass.
    float shine = pow(sat(0.5 + 0.5 * sin(q.x * 5.0 + q.y * 9.0 - iTime * 1.1)), 8.0);
    col += shine * 0.13;
    col *= 1.0 - 0.45 * smoothstep(0.55, 1.2, r);
    col = sat(col);
    if (uLive > 0.5) {
        vec2 m = kaleidoscopeFold(p, 12.0, iTime * 0.05);
        vec3 back = scr(abs(fract((m + vec2(0.5 + 0.1 * sin(t), 0.5)) * 0.5) * 2.0 - 1.0));
        fragColor = vec4(mix(back * 0.8, col, 0.55 + 0.3 * uStrength), 1.0); return;
    }
    fragColor = vec4(col, 0.75 + 0.2 * uStrength);
}
