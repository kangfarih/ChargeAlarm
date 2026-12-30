uniform int   p_tube;  // @label("Picture tube") @options("Colour", "Black and white", "Green", "Amber") @default(0)
uniform float p_snow;  // @label("Static") @range(0.0, 1.5) @default(0.8)
uniform float p_roll;  // @label("Rolling picture") @range(0.0, 1.5) @default(1.0)
uniform float p_dips;  // @label("Power failing") @range(0.0, 1.0) @default(0.6)
uniform float p_shine; // @label("Shine on the glass") @range(0.0, 1.5) @default(0.8)
uniform float p_card;  // @label("Test card") @range(0.0, 1.0) @default(0.7)

// How open the picture is. x: its height and y: its width, 1 when all is well. z: how bright the line it folds into is.
vec3 oldtv_power(float t, float dips) {
    // It warms up: a dot, a line, then the picture.
    float on = smoothstep(0.35, 0.75, t);
    float wide = smoothstep(0.05, 0.35, t);
    float hot = smoothstep(0.75, 0.30, t);
    // Every now and then the power fails, the picture folds up, and it comes back.
    float turn = (t - 2.0) / 9.0, n = floor(turn), f = (turn - n) * 9.0;
    if (n >= 0.0 && hash(vec2(n, 4.0)) < dips) {
        float at = 3.0 + 3.0 * hash(vec2(n, 6.0));
        float shut = smoothstep(at, at + 0.16, f) * smoothstep(at + 0.95, at + 0.70, f);
        float thin = smoothstep(at + 0.14, at + 0.40, f) * smoothstep(at + 0.72, at + 0.62, f);
        on = min(on, 1.0 - shut);
        wide = min(wide, 1.0 - 0.96 * thin);
        hot = max(hot, shut);
    }
    return vec3(max(on, 0.004), wide, hot);
}

// The test card a station sent when nothing was on. The alarm screen of a phone is plain, so this is the picture on the
// tube. p: in units of the short side, size: of the screen.
vec3 oldtv_card(vec2 p, vec2 size) {
    // On a phone the round part stands above the alarm's words, on a wide screen in the middle.
    float tall = step(1.2, size.y);
    vec2 q = p - vec2(0.5 * size.x, mix(0.53 * size.y, 0.195 * size.y, tall));
    // A grid of thin lines, and a frame of dark and light blocks.
    vec2 g = abs(fract(q / 0.115) - 0.5) * 0.115;
    vec3 c = vec3(0.075) + 0.20 * smoothstep(0.0545, 0.0565, max(g.x, g.y));
    vec2 side = min(p, size - p);
    float frame = step(min(side.x, side.y), 0.055);
    c = mix(c, vec3(0.05 + 0.42 * step(0.5, fract((q.x + q.y) / 0.115 * 0.5 + 0.25))), frame * 0.8);
    q /= mix(1.0, 0.70, tall);
    float r = length(q), px = 0.002;
    if (r < 0.385) {
        // In the round: colour bars, a row of fine lines, steps of grey, and a cross.
        vec3 d = vec3(0.05);
        float bar = floor((q.x + 0.385) / 0.77 * 7.0);
        if (q.y < -0.060) d = 0.62 * vec3(mod(floor(bar / 1.0), 2.0) < 0.5 ? 1.0 : 0.08, bar < 3.5 ? 1.0 : 0.08, mod(floor((bar + 0.0) / 2.0), 2.0) < 0.5 ? 1.0 : 0.08);
        else if (q.y < 0.060) d = vec3(0.10 + 0.50 * step(0.5, fract(q.x * (18.0 + 26.0 * floor((q.x + 0.385) / 0.193)))));
        else if (q.y < 0.180) d = vec3(floor((q.x + 0.385) / 0.77 * 6.0) / 5.0 * 0.62);
        else d = mix(vec3(0.62, 0.10, 0.07), vec3(0.06), step(0.085, abs(q.x)));
        d = mix(d, vec3(0.72), smoothstep(px * 2.0, px, min(abs(q.x), abs(q.y))) * step(abs(q.y), 0.060));
        c = mix(d, vec3(0.70), smoothstep(0.378, 0.381, r));
    }
    return c;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y), t = iTime;
    vec2 asp = iResolution.xy / unit;

    // The bulge of the tube, and the rounded mask it sits behind.
    vec2 cc = uv - 0.5;
    vec2 bulge = cc * (1.0 + vec2(0.10, 0.055) * (cc.yx * cc.yx) * 4.0) * vec2(1.045, 1.022);
    vec2 q = abs(bulge) * asp - (0.5 * asp - 0.085);
    float mask = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.085;          // below 0 is glass
    float glass = smoothstep(0.004, -0.004, mask);

    vec3 power = oldtv_power(t, p_dips);
    vec2 tube = bulge / vec2(power.y, power.x) + 0.5;                            // where on the picture this is
    float seen = smoothstep(0.502, 0.498, abs(tube.x - 0.5)) * smoothstep(0.503, 0.497, abs(tube.y - 0.5));

    // The picture loses its hold and rolls, with the dark bar between two pictures.
    float turn = t / 6.5, n = floor(turn), f = turn - n;
    float loose = step(0.35, hash(vec2(n, 2.0))) * smoothstep(0.42, 0.50, f) * smoothstep(0.86, 0.78, f);
    float roll = p_roll * step(0.35, hash(vec2(n, 2.0))) * smoothstep(0.42, 0.84, f) * (1.0 + floor(2.0 * hash(vec2(n, 8.0))));
    roll = p_roll > 0.02 ? floor(roll + 0.001) + smoothstep(0.0, 1.0, fract(roll)) * step(f, 0.84) : 0.0;
    float ry = fract(tube.y + roll);
    float gapBar = (smoothstep(0.050, 0.030, ry) + smoothstep(0.975, 0.985, ry)) * step(0.001, fract(roll));

    // Lines pulled sideways: a small wobble always, a strong one while it rolls, and a hook at the top.
    float hum = exp(-sq((fract(tube.y - t * 0.11) - 0.5) * 7.0));
    float pull = (vnoise(vec2(tube.y * 190.0, t * 31.0)) - 0.5) * (0.0022 + 0.010 * loose + 0.006 * hum);
    pull += sin(tube.y * 9.0 + t * 2.1) * 0.0018 + loose * 0.035 * sin(ry * 11.0 + t * 7.0) * p_roll;
    pull += 0.055 * exp(-tube.y * 26.0) * (0.4 + 0.6 * vnoise(vec2(t * 5.0, 2.0)));

    // Static: fine grain, dashes along the lines, and now and then a storm of it.
    float storm = sat(smoothstep(0.70, 0.92, vnoise(vec2(t * 0.75, 9.0))) + 0.6 * loose + smoothstep(1.6, 0.7, t));
    float seed = fract(t * 7.123) * 97.0;
    float line_ = floor(tube.y * asp.y * 330.0);
    float grain = hash(vec2(floor(tube.x * asp.x * 330.0), line_) + seed);
    float dash = hash(vec2(floor(tube.x * asp.x * 42.0 + 9.0 * hash(vec2(line_, seed))), line_) + seed * 1.3);
    float snow = mix(grain, step(0.80, dash) * 0.9 + grain * 0.35, 0.55);
    float amount = p_snow * (0.07 + 0.50 * storm);

    // Scan lines, each with a bright middle, and the red, green and blue stripes of the tube.
    float scan = 0.5 + 0.5 * cos((bulge.y + 0.5) * asp.y * 180.0 * 6.28318);      // fixed to the glass, so a folding picture makes no pattern
    float slot = fract(uv.x * asp.x * 1080.0 / 9.0) * 3.0;
    vec3 stripes = vec3(step(slot, 1.0), step(1.0, slot) * step(slot, 2.0), step(2.0, slot));
    float flicker = 0.93 + 0.07 * vnoise(vec2(t * 23.0, 1.0)) - 0.10 * storm * vnoise(vec2(t * 13.0, 5.0));
    float dim = 1.0 - 0.62 * smoothstep(0.55, 1.35, length(bulge * vec2(1.75, 1.9)));

    // The line the picture folds into, and the glow round it.
    vec2 fold = abs(bulge) * asp;
    float reachX = 0.5 * asp.x * power.y;
    float beam = power.z * (exp(-fold.y * 150.0) + 0.22 * exp(-fold.y * 16.0)) * smoothstep(reachX + 0.05, reachX - 0.02, fold.x);

    // Light of the room on the glass: a tall window up on the left, bent by the bulge, and a soft rim.
    vec2 w = (bulge * asp - vec2(-0.29, -0.36 * asp.y)) * vec2(1.0, 0.62);
    w.x += 0.55 * w.y * w.y + 0.10 * w.y;
    vec2 pane = abs(w) - vec2(0.105, 0.150);
    float window = smoothstep(0.018, -0.022, max(pane.x, pane.y)) * smoothstep(0.004, 0.011, abs(w.x)) * smoothstep(0.004, 0.011, abs(w.y));
    float shine = p_shine * (0.085 * window * (0.6 - 1.6 * w.y) + 0.10 * smoothstep(-0.050, -0.004, mask) * smoothstep(0.35, -0.5, bulge.y));

    // The mask round the tube: dark plastic with a lit lip.
    float lip = smoothstep(0.016, 0.004, abs(mask - 0.008));
    vec3 frame = vec3(0.020, 0.018, 0.017) + vec3(0.095, 0.088, 0.080) * lip * (0.35 + 0.65 * smoothstep(-0.4, 0.5, bulge.y));

    vec3 tint = p_tube == 2 ? vec3(0.30, 1.0, 0.42) : p_tube == 3 ? vec3(1.0, 0.66, 0.18) : vec3(1.0, 0.97, 0.90);
    vec3 spark = p_tube < 2 ? vec3(0.80, 0.92, 1.0) : tint;

    if (uLive > 0.5) {
        vec2 at = vec2(sat(tube.x + pull), ry);
        float bleed = 0.0030 + 0.004 * storm;
        vec3 c = vec3(scr(at + vec2(bleed, 0.0)).r, scr(at).g, scr(at - vec2(bleed, 0.0)).b);
        // The test card, its colours smeared sideways, with a ghost beside every shape.
        vec2 m = vec2(tube.x + pull, ry) * asp;
        vec3 card = oldtv_card(m, asp);
        card = vec3(oldtv_card(m + vec2(bleed * 1.4, 0.0), asp).r, card.g, oldtv_card(m - vec2(bleed * 1.4, 0.0), asp).b);
        card += 0.16 * oldtv_card(m - vec2(0.028, 0.0), asp);
        // It is held down where the alarm's words are.
        float words = exp(-sq(sq((uv.y - 0.44) * 6.5)));
        c = mix(c * 0.9, card, p_card * (1.0 - 0.55 * words)) + 0.10 * scr(at);
        float grey = dot(c, vec3(0.30, 0.59, 0.11));
        c = p_tube == 0 ? mix(vec3(grey), c, 0.80) * tint : vec3(pow(max(grey, 0.0), 0.90)) * tint;
        c = c * 1.55 + 0.035 * tint;                                              // the tube is never quite black
        c = mix(c, vec3(snow) * tint, sat(amount));
        c *= 1.0 - 0.94 * sat(gapBar);
        c *= flicker * (1.0 + 0.16 * hum) * dim;
        c *= 0.62 + 0.55 * scan * (1.0 - 0.35 * sat(grey));
        if (p_tube == 0) c *= 0.88 + 0.36 * stripes;
        c *= seen * (0.35 + 0.65 * smoothstep(0.0, 0.8, power.x));
        c += spark * beam * 1.5;
        c += vec3(0.85, 0.92, 1.0) * shine;
        fragColor = vec4(sat(mix(frame, c, glass)), 1.0);
        return;
    }
    // Over other apps: static, lines, bars and shine lie on the picture, and the mask covers its edges.
    vec3 col = vec3(snow) * tint;
    float a = sat(amount * (0.55 + 0.45 * snow));
    float dark = 0.30 * (1.0 - scan) + 0.45 * (1.0 - dim) + 0.10 * (1.0 - flicker);
    float all = a + dark * (1.0 - a);
    col = col * a / max(all, 0.001);
    if (p_tube > 1) { col = mix(tint * 0.35, col, sat(all * 1.6)); all = max(all, 0.30); }
    all = max(all, 0.85 * sat(gapBar) * p_roll);
    col *= 1.0 - 0.9 * sat(gapBar);
    float out_ = 1.0 - seen;                                                      // folded away: the tube is dark
    col = mix(col, vec3(0.012), out_); all = max(all, 0.94 * out_);
    col += spark * beam * 1.5; all = max(all, sat(beam * 1.2));
    float lit = sat(shine + 0.05 * hum);
    col = mix(col, vec3(0.85, 0.92, 1.0), lit / max(lit + all, 0.001)); all = all + lit * (1.0 - all);
    fragColor = vec4(sat(mix(frame, col, glass)), mix(0.97, sat(all) * uStrength, glass));
}
