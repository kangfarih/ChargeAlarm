uniform float p_waves;   // @label("Waves") @range(0.0, 2.0) @default(1.0)
uniform float p_rays;    // @label("Light from above") @range(0.0, 1.5) @default(1.0)
uniform float p_bubbles; // @label("Bubbles") @range(0.0, 1.5) @default(1.0)
uniform float p_clear;   // @label("Clear water") @range(0.0, 1.0) @default(0.5)
uniform vec3  p_tint;    // @label("Water colour") @color @default(0.05, 0.50, 0.66)
// @detail("Low", "Medium", "High") @default(2)

// How high the water stands above its rest at x. It sloshes from side to side, with swell and ripples on top.
float water_wave(float x, float t, float rough, float back) {
    float h = (x - 0.5) * 0.030 * sin(t * 1.35 + back) + 0.010 * cos((x - 0.5) * 6.28318 + back) * sin(t * 2.3 + back);
    h += 0.0085 * sin(x * 7.3 + t * 1.5 + back * 2.1) + 0.0050 * sin(x * 13.7 - t * 2.1 + back * 4.7);
    h += (vnoise(vec2(x * 9.0 + back * 7.0, t * 1.1)) - 0.5) * 0.016 + (vnoise(vec2(x * 26.0 - t * 1.3, t * 1.9 + back * 5.0)) - 0.5) * 0.006;
    return h * rough;
}

// The net of light that waves throw on what lies under them.
float water_net(vec2 p, float t) {
    vec2 q = p + 0.22 * vec2(vnoise(p * 1.7 + t * 0.31), vnoise(p * 1.7 + 9.0 - t * 0.27));
    vec2 a = voronoi(q * 3.1 + vec2(t * 0.16, t * 0.10));
    float n = exp(-(a.y - a.x) * 9.0) * 0.8;
    if (DETAIL > 0) {
        vec2 b = voronoi(q * 4.3 - vec2(t * 0.13, -t * 0.12) + 7.0);
        n = n * 0.75 + exp(-(b.y - b.x) * 9.0) * 0.5;
    }
    return n * n;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y), t = iTime;
    vec2 p = uv * iResolution.xy / unit;
    float wide = iResolution.x / unit, tall = iResolution.y / unit;

    // It pours in to the battery's level, with rough water while it rises, and overshoots a little.
    float rise = 1.0 - exp(-t * 1.05) * (cos(t * 2.1) * 0.85 + 0.15);
    float stand = tall * (1.0 - 0.90 * uPercent / 100.0 * rise * uFade);
    float rough = p_waves * (1.0 + 2.6 * exp(-t * 0.7)) * (0.9 + 0.3 * uStrength);
    float x = p.x / max(wide, 1.0) * (1.0 + 0.8 * (wide - 1.0));

    // We look from just above the water: the near edge of its surface is lower on the screen than the far one.
    float near_ = stand + water_wave(x, t, rough, 0.0) + 0.018;
    float back = stand - 0.026 + 0.55 * water_wave(x * 1.4 + 0.2, t, rough, 1.7);
    back = min(back, near_ - 0.004);
    float px = 1.5 / unit;
    float under = smoothstep(near_ - px, near_ + px, p.y);
    float top_ = smoothstep(back - px, back + px, p.y) * (1.0 - under);
    float deep = max(p.y - near_, 0.0);
    float down = sat(deep / 1.5);

    // Low battery: the water is dirty and red.
    vec3 hue = uKind < 0.5 ? p_tint : vec3(0.60, 0.13, 0.06);
    vec3 lightHue = mix(hue * 1.9, vec3(1.0), 0.42);

    // Light under water: shafts that lean and wander, and the bright net, both dying away with depth.
    float fan = (p.x - 0.5 * wide - 0.18) / (0.75 + deep * 0.55);
    float shaft = vnoise(vec2(fan * 6.5 + t * 0.10, t * 0.16)) * 0.65 + vnoise(vec2(fan * 17.0 - t * 0.17, t * 0.24 + 5.0)) * 0.35;
    shaft = smoothstep(0.42, 0.86, shaft) * exp(-deep * 1.25) * smoothstep(0.0, 0.10, deep) * p_rays;
    float net = 0.0;
    if (under > 0.0 && deep < 1.7) net = water_net(vec2(p.x, deep * 1.25) * (1.0 + 0.25 * down), t) * exp(-deep * 1.7) * smoothstep(1.7, 1.2, deep) * p_rays;

    // Bubbles: strings of them that wobble up from the bottom, small and fast, big and slow.
    vec4 bub = vec4(0.0);                                        // xy: which way its skin leans, z: its rim, w: its glint
    if (under > 0.0 && p_bubbles > 0.0) {
        for (int i = 0; i < 26; i++) {
            if (DETAIL < 2 && i > 16) break;
            if (DETAIL < 1 && i > 8) break;
            float k = float(i);
            vec2 h = hash2(vec2(k, 13.0));
            float pipe = floor(h.x * 5.0);                      // which string it belongs to
            float size = 0.0045 + 0.0165 * h.y * h.y * h.y;
            float clock = t * (0.16 + 0.10 * h.y) + k * 0.381;
            float n = floor(clock), f = clock - n;
            if (hash(vec2(k, n)) > 0.35 + 0.5 * p_bubbles) continue;
            float from = wide * (0.10 + 0.20 * pipe + 0.03 * hash(vec2(n, k + 3.0)));
            float deepAt = (tall - stand + 0.05) * (1.0 - f * (0.85 + 0.15 * f));
            vec2 at = vec2(from + (0.010 + size) * sin(deepAt * 17.0 + k * 2.4) + 0.035 * (f - 0.5) * sin(k), near_ + 0.012 + deepAt);
            size *= 0.75 + 0.45 * f;                            // it swells as it comes up
            vec2 d = p - at;
            d.y *= 1.0 + 0.16 * sin(t * 8.0 + k * 3.0) + 9.0 * size;
            float r = length(d) / size;
            if (r > 1.25) continue;
            float in_ = smoothstep(1.03, 0.95, r);
            float rim = smoothstep(0.60, 0.97, r) * in_;
            float glint = smoothstep(0.30, 0.12, length(d / size - vec2(-0.38, -0.42))) + 0.5 * smoothstep(0.60, 0.95, r) * smoothstep(0.25, 0.75, dot(d / size, vec2(0.35, 0.65))) * in_;
            bub = vec4(d / size * in_ * r * r, max(bub.z, rim), max(bub.w, glint));
        }
    }
    // Fine dust hanging in the water.
    vec2 speckAt = vec2(p.x + 0.03 * sin(t * 0.4 + p.y * 3.0), p.y + t * 0.012) * 26.0;
    vec2 sc = floor(speckAt), sf = fract(speckAt) - 0.2 - 0.6 * hash2(sc);
    float dust = smoothstep(0.065, 0.0, length(sf)) * step(0.80, hash(sc + 3.0)) * under * (0.35 + shaft * 2.0) * 0.5;

    // The skin of the water: a bright line at the front, thicker where the wave stands up, and the surface behind it.
    float front = exp(-abs(p.y - near_) * 230.0);
    float lit = 0.55 + 0.75 * vnoise(vec2(x * 11.0 + t * 0.8, t * 0.7));
    float glow = exp(-deep * 24.0) * under;
    float across = sat((p.y - back) / max(near_ - back, 0.001));
    float sheet = vnoise(vec2(x * 15.0 - t * 0.7, across * 2.6 + t * 0.5)) * 0.6 + vnoise(vec2(x * 41.0 + t, across * 5.0)) * 0.4;
    vec3 topHue = mix(hue * 0.75, lightHue, 0.20 + 0.70 * smoothstep(0.45, 0.80, sheet));
    float far_ = exp(-abs(p.y - back) * 420.0) * (1.0 - under);

    // Drops thrown up while it pours in, and a few afterwards.
    float drops = 0.0;
    for (int i = 0; i < 12; i++) {
        if (DETAIL < 1 && i > 5) break;
        float k = float(i), clock = t * 0.9 + k * 0.37, n = floor(clock), f = (clock - n) / 0.9;
        vec2 h = hash2(vec2(k + 31.0, n));
        if (hash(vec2(n, k + 50.0)) > 0.12 * p_waves + 0.9 * exp(-t * 0.55)) continue;
        float v = 0.16 + 0.22 * h.y;
        vec2 at = vec2(h.x * wide + (h.y - 0.5) * 0.10 * f, stand - v * f * 1.9 + 0.52 * f * f);
        drops = max(drops, smoothstep(1.0, 0.55, length((p - at) * vec2(1.0, 0.8)) / (0.0035 + 0.006 * h.y)) * (1.0 - under));
    }

    // The colour of the water itself: light and green near the top, dark and blue far down.
    vec3 body = mix(hue * 0.92, hue * vec3(0.10, 0.20, 0.34), smoothstep(0.0, 1.0, down * 1.15));
    body += lightHue * (0.34 * shaft + 0.42 * net + 0.30 * glow + dust);
    vec3 skin = mix(lightHue, vec3(1.0), 0.55);

    if (uLive > 0.5) {
        // What lies behind the water is bent by the waves and by the bubbles.
        vec2 bend = vec2(vnoise(vec2(p.y * 9.0 - t * 1.1, t * 0.6)) - 0.5, vnoise(vec2(p.x * 8.0, p.y * 7.0 + t * 0.9)) - 0.5) * 0.020;
        vec3 dry = scr(uv);
        vec3 wet = scr(uv + (bend - bub.xy * 0.05) * under);
        vec3 c = mix(wet * (hue * 1.3 + 0.25), body, mix(0.94, 0.52, p_clear) + 0.20 * down * p_clear);
        c += bub.z * lightHue * 0.42 + bub.w * vec3(0.85);
        vec3 above = mix(dry, topHue, top_ * 0.80);
        above += skin * (far_ * 0.35 + drops * 0.85);
        c = mix(above, c, under) + skin * front * lit * 0.85;
        fragColor = vec4(sat(c), 1.0);
        return;
    }
    // Over other apps: see-through water, thicker further down.
    vec3 col = body + bub.z * lightHue * 0.42 + bub.w * vec3(0.85);
    float a = under * sat(mix(0.80, 0.50, p_clear) + 0.22 * down + 0.25 * (shaft + net) + 0.5 * bub.w);
    float over = max(top_ * 0.70, max(far_ * 0.35, drops * 0.85));
    col = mix(mix(topHue, skin, sat(far_ + drops)), col, under);
    a = max(a, over);
    float line_ = sat(front * lit);
    col = mix(col, skin, line_); a = max(a, line_ * 0.9);
    fragColor = vec4(sat(col), sat(a));
}
