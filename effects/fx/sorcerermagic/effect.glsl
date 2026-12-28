// ---- Sorcerer magic: golden-orange mandalas, a turning sigil and a shower of sling-ring sparks. ----

// Distance to the outline of a regular n-sided polygon with inner radius `rad`.
float polyLine(vec2 c, float n, float rad, float rot) {
    float r = length(c), a = atan(c.y, c.x) - rot, sec = 6.2831853 / n;
    float x = a + sec * 0.5;
    x = sec * fract(x / sec) - sec * 0.5;
    return abs(r * cos(x) - rad * cos(sec * 0.5));
}

// One mandala, radius about 0.47 around the origin.
float mandala(vec2 c, float t, float seed) {
    float r = length(c), ang = atan(c.y, c.x);
    float m = 1.2 * exp(-sq((r - 0.47) / 0.004)) + 0.8 * exp(-sq((r - 0.44) / 0.0025))
            + 0.9 * exp(-sq((r - 0.31) / 0.003)) + 0.6 * exp(-sq((r - 0.12) / 0.003));
    // Tick ring and a dashed ring turning the other way.
    float tick = step(0.55, fract((ang + t * 0.1) * 48.0 / 6.2831853));
    m += 0.7 * tick * exp(-sq((r - 0.415) / 0.011));
    float dash = step(0.35, fract((ang - t * 0.22) * 12.0 / 6.2831853));
    m += 0.9 * dash * exp(-sq((r - 0.345) / 0.005));
    // Hexagram of two turning triangles, an octagon and a turning square in the heart.
    float tri = min(polyLine(c, 3.0, 0.15, t * 0.2), polyLine(c, 3.0, 0.15, t * 0.2 + 1.0471976)) ;
    m += 1.3 * exp(-sq(tri / 0.0035)) * step(r, 0.31);
    m += 0.9 * exp(-sq(polyLine(c, 8.0, 0.2, -t * 0.3) / 0.003)) * step(r, 0.24);
    m += 0.8 * exp(-sq(polyLine(c, 4.0, 0.07, t * 0.5) / 0.0025));
    // Sigil marks in a band: an upright stroke with a crossbar at a changing height.
    float seg = 24.0, pos = (fract(ang / 6.2831853 + t * 0.012) ) * seg;
    float n = floor(pos), lx = fract(pos) - 0.5, ly = (r - 0.375) / 0.025;
    if (ly > 0.0 && ly < 1.0) {
        float h = hash(vec2(n, seed));
        float bar = exp(-sq(lx / 0.05)) * step(0.08, ly) * step(ly, 0.92);
        float cross = exp(-sq((ly - (0.25 + 0.5 * h)) / 0.09)) * step(abs(lx), 0.28);
        float diag = exp(-sq((ly - 0.5 - lx * (h - 0.5) * 2.0) / 0.09)) * step(0.5, h) * step(abs(lx), 0.3);
        m += 0.8 * (bar + cross * 0.8 + diag * 0.7);
    }
    return m;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y;
    float t = iTime;
    float grow = smoothstep(0.0, 2.5, t);
    float e = edge(uv);
    float fit = min(asp.x, 1.0);
    vec2 c = (uv - 0.5) * asp / fit;
    float r = length(c);

    // The big mandala behind the text, and two small ones turning the other way.
    float draw = smoothstep(0.0, 2.0, t);
    float sweep = fract(atan(c.y, c.x) / 6.2831853 + 0.25);
    float reveal = smoothstep(sweep - 0.02, sweep, t / 1.6);
    float pulse = 0.8 + 0.2 * sin(t * 2.6);
    float m = mandala(c, t, 3.0) * reveal * pulse;
    vec2 s1 = (vec2(0.16, 0.12) - 0.5) * asp / fit, s2 = (vec2(0.86, 0.88) - 0.5) * asp / fit;
    float sm = 0.45 * mandala((c - s1) * 2.6, -t * 1.3, 8.0) + 0.45 * mandala((c - s2) * 2.2, -t, 5.0);
    m += sm * draw;

    // A warm glow behind the rings, and fire-lit edges.
    float glow = exp(-sq((r - 0.4) / 0.14)) * 0.16 * draw;
    float fl = fbm(c * 3.0 + vec2(0.0, -t * 0.7));
    float edgeFire = smoothstep(0.55, 1.1, e + (fl - 0.5) * 0.5) * (0.6 + 0.6 * fl) * grow;

    // Sparks thrown off the turning ring, flying out with a short streak.
    float sparks = 0.0;
    for (int k = 0; k < 44; k++) {
        float h = hash(vec2(float(k), 29.0));
        float life = fract(t * (0.35 + 0.4 * h) + hash(vec2(float(k), 3.0)));
        float a0 = h * 6.2831853 + t * 0.7;
        vec2 dir = vec2(cos(a0 + 0.9), sin(a0 + 0.9)) * 0.55 + vec2(cos(a0), sin(a0)) * 0.9 + vec2(0.0, 0.25 * life);
        vec2 sp = vec2(cos(a0), sin(a0)) * 0.46 + dir * life * 0.55;
        float dd = segDist(c, sp, sp - normalize(dir) * (0.025 + 0.05 * (1.0 - life)));
        sparks += exp(-dd * dd * 90000.0) * (1.0 - life) * 1.3 + exp(-dd * dd * 2500.0) * (1.0 - life) * 0.12;
    }
    sparks *= smoothstep(0.3, 1.6, t);

    vec3 orange = vec3(1.0, 0.5, 0.06), gold = vec3(1.0, 0.82, 0.32), ember = vec3(0.85, 0.2, 0.02);
    vec3 fcol = mix(vec3(0.12, 0.03, 0.0), ember, smoothstep(0.0, 0.5, edgeFire));
    fcol = mix(fcol, orange, smoothstep(0.5, 1.0, edgeFire));
    float fireA = sat(edgeFire) * 0.85;
    vec3 lineCol = mix(orange, gold, sat(m * 0.5)) * 1.1;
    float lines = sat(m + glow + sparks);

    if (uLive > 0.5) {
        float sw = 0.05 * grow * exp(-r * 3.0) * sin(t * 0.6);
        vec3 base = scr(uv + sw * vec2(c.y, -c.x));
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        base = mix(base, lum * vec3(1.0, 0.72, 0.4), 0.7 * grow);
        fragColor = vec4(sat(mix(base, fcol, fireA) + lineCol * lines + gold * sparks * 0.3), max(grow, fireA)); return;
    }
    float shade = smoothstep(0.3, 1.1, e) * 0.5 * grow;
    float a = max(fireA, shade);
    vec3 col = mix(vec3(0.07, 0.02, 0.0), fcol, fireA / max(a, 1e-3));
    vec3 lit = mix(col, lineCol, lines / max(a + lines, 1e-3));
    fragColor = vec4(lit, a + lines);
}
