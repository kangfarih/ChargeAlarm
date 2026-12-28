uniform float p_stars; // @label("Star amount") @range(0.3, 1.7) @default(1.0)
// Streaks flying out of the middle. a is the direction from 0 to 1, r the distance.
float warpspeedLayer(float a, float r, float many, float t, float amount) {
    float x = a * many;
    float id = mod(floor(x), many);
    vec2 h = hash2(vec2(id, many));
    float u = fract((0.05 + 0.13 * h.x) / r + t * (0.55 + 0.7 * h.y) + h.x * 7.0);   // 0 at the head, growing towards the middle
    float thin = smoothstep(0.42, 0.0, abs(fract(x) - 0.5));
    return thin * exp(-u * 7.0) * smoothstep(0.0, 0.015, u) * step(1.0 - 0.62 * amount, hash(vec2(id, many + 3.0)));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x - 0.5, (uv.y - 0.5) * tall);
    p += 0.02 * vec2(sin(iTime * 0.7), cos(iTime * 0.9));     // the ship is never quite still
    float r = max(length(p), 0.004);
    vec2 dir = p / r;
    float a = atan(p.y, p.x) / 6.28318 + 0.5;
    // Now and then the engines surge.
    float surge = pow(0.5 + 0.5 * sin(iTime * 0.55), 6.0);
    vec3 col = vec3(0.01, 0.012, 0.05);
    // Clouds of light streaming past, stretched along the way you fly.
    float gas = fbm(vec2(dir.x * 2.2 + 4.0, dir.y * 2.2) + 0.6 * log(r) * vec2(1.0, 0.4) - vec2(iTime * 0.7, iTime * 0.28));
    float gas2 = fbm(vec2(dir.y * 3.1 - 2.0, dir.x * 3.1) + 0.8 * log(r) - iTime * 0.9);
    col += vec3(0.12, 0.2, 0.75) * smoothstep(0.35, 0.8, gas) * smoothstep(0.02, 0.6, r);
    col += vec3(0.5, 0.1, 0.62) * smoothstep(0.42, 0.85, gas2) * smoothstep(0.05, 0.8, r) * 0.8;

    float fade = smoothstep(0.03, 0.22, r);
    float s1 = warpspeedLayer(a, r, 150.0, iTime * 0.8, p_stars);
    float s2 = warpspeedLayer(a, r, 90.0, iTime, p_stars);
    float s3 = warpspeedLayer(a, r, 46.0, iTime * 1.25, p_stars);
    float push = (0.75 + 0.6 * surge) * fade * (0.6 + 0.5 * uStrength);
    col += (vec3(0.55, 0.72, 1.0) * s1 * 0.8 + vec3(0.85, 0.92, 1.0) * s2 * 1.2 + vec3(0.75, 0.65, 1.0) * s3 * 1.1) * push;
    // Light gathering where you are headed.
    col += vec3(0.5, 0.7, 1.0) * (0.3 * exp(-r * 7.0) + (0.12 + 0.3 * surge) * exp(-r * 2.6));
    col = sat(col);
    if (uLive > 0.5) {
        vec3 back = vec3(0.0);
        for (int i = 0; i < 8; i++) back += scr(0.5 + (uv - 0.5) * (1.0 - float(i) * 0.035 * (0.5 + surge)));
        fragColor = vec4(sat(back / 8.0 * 0.4 + col), 1.0); return;
    }
    fragColor = vec4(col, 0.95);
}
