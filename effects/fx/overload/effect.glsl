// One writhing lightning bolt from a to b. Both ends sit outside the screen.
float bolt(vec2 p, vec2 a, vec2 b, float t, float seed) {
    vec2 ab = b - a; float len = length(ab); vec2 dir = ab / len, side = vec2(-dir.y, dir.x);
    float k = dot(p - a, dir);
    float off = (fbm(vec2(k * 2.5 + seed, t * 3.0)) - 0.5) * 0.30
              + (fbm(vec2(k * 9.0 + seed * 3.1, t * 9.0)) - 0.5) * 0.07
              + (vnoise(vec2(k * 45.0 + seed, t * 30.0)) - 0.5) * 0.012;
    float d = abs(dot(p - a, side) - off);
    return 0.0009 / (d + 0.0006) + 0.01 / (d * 10.0 + 0.02) * 0.3;
}

// A point on the border of the screen, pushed a little outside it.
vec2 borderPoint(float side, float pos, vec2 asp) {
    float m = 0.08;
    if (side < 1.0) return vec2(pos * asp.x, -m);
    if (side < 2.0) return vec2(asp.x + m, pos);
    if (side < 3.0) return vec2(pos * asp.x, 1.0 + m);
    return vec2(-m, pos);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y, p = uv * asp;
    float t = iTime;
    vec3 blue = vec3(0.45, 0.75, 1.0);
    float lit = 0.0;
    for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float life = 0.6 + 0.4 * hash(vec2(fk, 9));
        float phase = t / life + fk * 0.41, id = floor(phase), f = fract(phase);
        float env = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.55, 1.0, f));
        float flick = 0.55 + 0.45 * vnoise(vec2(t * 35.0, fk));
        float s1 = floor(hash(vec2(id, fk)) * 4.0);
        float s2 = mod(s1 + 1.0 + floor(hash(vec2(id, fk + 5.0)) * 3.0), 4.0);
        vec2 a = borderPoint(s1, 0.1 + 0.8 * hash(vec2(id, fk + 20.0)), asp);
        vec2 b = borderPoint(s2, 0.1 + 0.8 * hash(vec2(id, fk + 40.0)), asp);
        lit += bolt(p, a, b, t, id * 13.0 + fk) * env * flick;
    }
    float e = edge(uv);
    float glow = smoothstep(0.7, 1.15, e + (fbm(p * 6.0 + t * 2.0) - 0.5) * 0.25) * (0.5 + 0.5 * vnoise(vec2(t * 12.0, 5.0)));
    vec3 col = mix(blue, vec3(1), sat(lit - 0.6));
    float a = glow * 0.4 + sat(lit);
    float flash = 0.06 * sat(max(0.0, lit - 2.0));
    if (uLive > 0.5) {
        float shake = sat(lit) * 0.003;
        vec3 base = scr(uv + vec2(vnoise(vec2(t * 50.0, 1.0)) - 0.5, vnoise(vec2(t * 50.0, 2.0)) - 0.5) * shake);
        vec3 c = mix(base, vec3(0.15, 0.35, 0.9), sat(a) * 0.55) + col * sat(lit - 0.3);
        fragColor = vec4(c, sat(a + lit)); return;
    }
    fragColor = vec4(col, (a + flash) * uStrength);
}
