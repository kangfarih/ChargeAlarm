// ---- Chaos magic: crimson energy that coils in from the edges, turning hex sigils, red sparks. ----

vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }

// Distance to the outline of a regular hexagon (flat sides) with inner radius r.
float hexLine(vec2 p, float r) {
    p = abs(p);
    float d = max(dot(p, vec2(0.8660254, 0.5)), p.y);
    return abs(d - r);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y;
    float t = iTime;
    float grow = smoothstep(0.0, 2.5, t);
    float e = edge(uv);
    float fit = min(asp.x, 1.0);
    vec2 c = (uv - 0.5) * asp / fit;
    float r = length(c), ang = atan(c.y, c.x);

    // Plasma that curls around the middle and slowly turns.
    vec2 q = rot2(c, 0.5 * sin(t * 0.25) + r * 0.6) * 2.2;
    vec2 w = vec2(fbm(q + vec2(t * 0.22, 0.0)), fbm(q + vec2(5.2, t * 0.27)));
    float plasma = fbm(q + 2.4 * w + vec2(0.0, -t * 0.18));
    float rim = smoothstep(0.2, 1.0, e);
    float mist = rim * (0.35 + 0.95 * plasma);

    // Thin, bright energy threads where the plasma crosses a level.
    float th1 = exp(-sq((plasma - 0.52) / 0.03));
    float th2 = exp(-sq((fbm(q * 1.6 + 3.0 * w + vec2(t * 0.3, 1.3)) - 0.5) / 0.028));
    float threads = (th1 + 0.8 * th2) * (0.2 + 1.1 * rim);

    // Turning hexagon sigils: three outlines, a tiny one and spokes.
    float pulse = 0.75 + 0.25 * sin(t * 3.0);
    float h1 = hexLine(rot2(c, t * 0.16), 0.33);
    float h2 = hexLine(rot2(c, -t * 0.22 + 0.5236), 0.33);
    float h3 = hexLine(rot2(c, t * 0.3), 0.18);
    float sigil = 1.2 * exp(-sq(h1 / 0.004)) + 1.2 * exp(-sq(h2 / 0.004)) + 0.9 * exp(-sq(h3 / 0.003));
    sigil += 0.7 * exp(-sq((r - 0.43) / 0.003)) + 0.5 * exp(-sq((r - 0.46) / 0.0022));
    float spokes = pow(max(0.0, cos((ang + t * 0.12) * 6.0)), 40.0) * exp(-sq((r - 0.38) / 0.05));
    sigil += 0.8 * spokes;
    float sweep = fract(ang / 6.2831853 + 0.25);
    sigil *= smoothstep(sweep - 0.02, sweep, t / 2.0) * pulse;
    for (int k = 0; k < 2; k++) {
        float ph = fract(t / 2.4 + float(k) * 0.5);
        sigil += exp(-sq((r - (0.46 + ph * 0.7)) / (0.004 + 0.02 * ph))) * (1.0 - ph) * 0.5 * smoothstep(1.0, 2.5, t);
    }

    // Small hexagons breaking loose and floating up.
    float hexes = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 3.0 + float(l) * 2.2;
        vec2 g = c * sc + vec2(0.0, t * (0.25 + float(l) * 0.15));
        vec2 cc = floor(g), f = fract(g) - 0.5;
        float h = hash(cc + 7.0 + float(l) * 3.0);
        float alive = step(0.82, h);
        float tw = 0.5 + 0.5 * sin(t * 2.0 + h * 40.0);
        float hs = 0.12 + 0.1 * hash(cc + 1.3);
        hexes += alive * tw * exp(-sq(hexLine(rot2(f, h * 6.0 + t * 0.5), hs) / 0.012)) * rim;
    }

    // Red sparks orbiting inward.
    float sparks = 0.0;
    for (int k = 0; k < 30; k++) {
        float h = hash(vec2(float(k), 17.0));
        float life = fract(t * (0.15 + 0.12 * h) + h);
        float rad = mix(1.1, 0.3, life);
        float an = h * 6.2831853 + life * 4.0;
        vec2 sp = vec2(cos(an), sin(an)) * rad * vec2(fit < 1.0 ? 0.62 : 1.0, 1.0);
        vec2 dd = c - sp;
        sparks += exp(-dot(dd, dd) * 7000.0) * sin(life * 3.14159) * 1.5 + exp(-dot(dd, dd) * 700.0) * sin(life * 3.14159) * 0.12;
    }
    sparks *= smoothstep(0.4, 2.0, t);

    float energy = (threads * 0.9 + hexes * 0.8) * grow;
    vec3 dark = vec3(0.2, 0.0, 0.03), red = vec3(0.95, 0.05, 0.14), hot = vec3(1.0, 0.55, 0.68);
    vec3 fcol = dark + red * (mist * 0.9 + energy * 0.7) + hot * (energy * energy * 0.5);
    float fireA = sat(mist * 0.85 + energy * 0.8) * grow;
    vec3 glowc = red * 1.1 + hot * 0.35;
    float lines = sat(sigil + sparks);

    if (uLive > 0.5) {
        float k = 0.012 * grow * rim;
        vec3 base = scr(uv + k * vec2(cos(ang + t * 0.6), sin(ang + t * 0.6)));
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        base = mix(base, lum * vec3(1.0, 0.35, 0.42), 0.7 * grow);
        fragColor = vec4(sat(mix(base, fcol, fireA * 0.9) + glowc * lines), max(grow, fireA)); return;
    }
    float shade = smoothstep(0.3, 1.1, e) * 0.55 * grow;
    float a = max(fireA, shade);
    vec3 col = mix(vec3(0.06, 0.0, 0.01), fcol, fireA / max(a, 1e-3));
    vec3 lit = mix(col, glowc, lines / max(a + lines, 1e-3));
    fragColor = vec4(lit, a + lines);
}
