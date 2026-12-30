uniform float p_often;  // @label("How often") @range(0.1, 1.0) @default(0.5)
uniform float p_tear;   // @label("Tearing") @range(0.0, 1.5) @default(1.0)
uniform float p_split;  // @label("Colour split") @range(0.0, 2.0) @default(1.0)
uniform float p_blocks; // @label("Broken blocks") @range(0.0, 1.5) @default(1.0)
uniform float p_snow;   // @label("Static") @range(0.0, 1.5) @default(1.0)

// How badly the signal is broken now: calm most of the time, then a fit that builds up, stutters and lets go.
float glitch_fit(float t, float often) {
    float turn = t / 2.6, n = floor(turn), f = turn - n;
    float bad = step(1.0 - (0.30 + 0.70 * often), hash(vec2(n, 3.0)));
    float from = 0.10 + 0.30 * hash(vec2(n, 5.0)), last = 0.22 + 0.36 * hash(vec2(n, 7.0));
    float on = smoothstep(from - 0.03, from + 0.03, f) * smoothstep(from + last, from + last - 0.05, f);
    float stutter = 0.45 + 0.55 * step(0.30, hash(vec2(floor(t * 9.0), 11.0)));
    return bad * on * stutter * (0.65 + 0.35 * hash(vec2(n, 9.0)));
}

// How far the strip of the picture at y is torn sideways. Tall strips move a little, thin ones a lot.
float glitch_tear(float y, float tick, float fit) {
    float move = 0.0;
    float tall = floor(y * 7.0 + hash(vec2(tick, 1.0)) * 7.0);
    float mid = floor(y * 24.0 + hash(vec2(tick, 2.0)) * 5.0);
    float thin = floor(y * 95.0);
    move += (hash(vec2(tall, tick)) - 0.5) * 0.16 * step(1.0 - 0.45 * fit, hash(vec2(tall, tick + 31.0)));
    move += (hash(vec2(mid, tick + 7.0)) - 0.5) * 0.34 * step(1.0 - 0.32 * fit, hash(vec2(mid, tick + 47.0)));
    move += (hash(vec2(thin, tick + 13.0)) - 0.5) * 0.22 * step(1.0 - 0.18 * fit, hash(vec2(thin, tick + 61.0)));
    return move;
}

// The pure colours a broken signal falls back to.
vec3 glitch_hue(float h) {
    if (h < 0.28) return vec3(1.0, 0.05, 0.42);
    if (h < 0.56) return vec3(0.0, 0.95, 0.95);
    if (h < 0.72) return vec3(0.20, 0.25, 1.0);
    if (h < 0.88) return vec3(0.15, 1.0, 0.35);
    return vec3(1.0, 0.92, 0.10);
}

// The picture that breaks: a battery filled to level, and dim rows of machine writing behind it. The alarm screen of a
// phone is plain, so without this there would be nothing to tear. p: in units of the short side, size: of the screen.
float glitch_sign(vec2 p, vec2 size, float level, float tick) {
    // On a phone it stands above the alarm's words, on a wide screen in the middle.
    float tall = step(1.2, size.y);
    vec2 q = p - vec2(0.5, mix(0.52, 0.19, tall)) * size;
    vec2 body = mix(vec2(0.150, 0.250), vec2(0.108, 0.172), tall);
    vec2 d = abs(q) - body + 0.035;
    float box = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.035;
    float light = smoothstep(0.0075, 0.0045, abs(box));
    vec2 k = abs(q - vec2(0.0, -body.y - 0.022)) - vec2(0.050, 0.012);
    light = max(light, step(max(k.x, k.y), 0.0));
    // Ten bars of charge.
    float up = (body.y - 0.022 - q.y) / (2.0 * body.y - 0.044) * 10.0;
    float inside = step(abs(q.x), body.x - 0.022) * step(0.0, up) * step(up, 10.0);
    light = max(light, inside * step(0.14, fract(up)) * (floor(up) < level * 10.0 - 0.01 ? 0.70 : 0.07));
    // Writing: words of random length on every line.
    float line_ = floor(p.y * 46.0);
    float letter = floor(p.x * 58.0);
    float word = step(0.30, hash(vec2(floor(letter / (2.0 + floor(5.0 * hash(vec2(line_, 3.0))))), line_)));
    float ink = word * step(letter, 58.0 * size.x * (0.25 + 0.75 * hash(vec2(line_, 5.0)))) * step(0.18, hash(vec2(line_, 6.0)));
    vec2 dots = floor(vec2(fract(p.x * 58.0) * 4.0, fract(p.y * 46.0) * 8.0));
    ink *= step(0.42, hash(dots + vec2(letter, line_) * 7.0 + tick)) * step(dots.x, 2.5) * step(dots.y, 5.5);
    return max(light, ink * 0.17 * smoothstep(-0.01, 0.03, box));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y);
    vec2 cell = uv * iResolution.xy / unit;                                      // the same size on every screen
    float t = iTime;
    float fit = sat(glitch_fit(t, p_often) * (0.75 + 0.35 * uStrength));
    float tick = floor(t * 13.0);
    float slow = floor(t * 5.0);

    // A weak shiver is always there, so the calm moments are not quite calm.
    float shiver = (vnoise(vec2(uv.y * 60.0, t * 9.0)) - 0.5) * 0.0035;
    float ripple = exp(-sq((uv.y - fract(t * 0.23) * 1.3 + 0.15) * 16.0));
    shiver += ripple * sin(uv.y * 190.0 + t * 30.0) * 0.006;
    float tear = glitch_tear(uv.y, tick, fit) * p_tear;
    float move = tear + shiver;

    // In a bad fit the whole picture slips up or down and hangs there.
    float slip = step(0.72, fit) * step(0.55, hash(vec2(slow, 21.0))) * (hash(vec2(slow, 23.0)) - 0.5) * 0.35 * p_tear;
    float seam = slip == 0.0 ? 0.0 : exp(-abs(fract(uv.y + slip) - 0.5 + 0.5) * 160.0);

    // Blocks of the picture that arrived wrong, in clusters that spread sideways.
    vec2 b = floor(cell * vec2(15.0, 30.0));
    float patch_ = vnoise(vec2(b.x * 0.16 + slow * 7.0, b.y * 0.42 + slow * 3.0));
    float broken = step(0.70 - 0.20 * fit * p_blocks, patch_) * step(0.35, hash(b + slow)) * step(0.05, fit * p_blocks);
    // Fewer broken pieces where the alarm's words are, so they stay readable.
    float words = exp(-sq(sq((uv.y - 0.44) * 7.0))) * smoothstep(0.46, 0.34, abs(uv.x - 0.5) * iResolution.x / unit);
    broken *= step(words * 0.9, hash(b + slow + 17.0));
    vec2 inner = fract(cell * vec2(15.0, 30.0));
    float kind = hash(b * 1.7 + slow);

    // Static breaks through in bands.
    float band = step(1.0 - 0.16 * fit * p_snow, hash(vec2(floor(uv.y * 34.0 + hash(vec2(tick, 4.0))), tick + 3.0))) * (1.0 - 0.80 * words);
    float speck = hash(floor(cell * vec2(170.0, 420.0)) + fract(t * 7.31) * 90.0);
    float dash = hash(vec2(floor(cell.x * 34.0 + speck * 1.4 + tick * 3.0), floor(cell.y * 420.0)) + tick);
    float snow = step(0.62, dash) * (0.55 + 0.45 * speck);

    // Loose bars of pure colour, left behind where a strip was torn away.
    float row = floor(uv.y * 24.0 + hash(vec2(tick, 2.0)) * 5.0);
    float start = hash(vec2(row, tick + 71.0)) * 1.2 - 0.2, span = 0.08 + 0.45 * hash(vec2(row, tick + 73.0));
    float bar = step(1.0 - 0.17 * fit * p_tear, hash(vec2(row, tick + 79.0))) * step(start, uv.x) * step(uv.x, start + span) * (1.0 - 0.75 * words);
    vec3 barHue = glitch_hue(hash(vec2(row, tick + 83.0)));

    float split = (0.0022 + 0.0055 * ripple + 0.020 * fit * hash(vec2(tick, 91.0)) + 0.10 * abs(tear)) * p_split;
    float scan = 0.5 + 0.5 * sin(uv.y * iResolution.y / unit * 1080.0 * 1.05);

    vec2 screen_ = iResolution.xy / unit;
    float level = uPercent / 100.0;
    vec3 ours = uKind < 0.5 ? vec3(0.55, 1.0, 0.92) : vec3(1.0, 0.42, 0.35);        // our own picture, in cold or warning light

    if (uLive > 0.5) {
        vec2 at = vec2(uv.x + move, fract(uv.y + slip + 1.0));
        if (broken > 0.5) {
            // The block shows another part of the picture, or one flat smear of it.
            vec2 from = (b + (hash2(b + slow) - 0.5) * vec2(9.0, 14.0)) / vec2(15.0, 30.0) * unit / iResolution.xy;
            at = kind < 0.5 ? from + inner / vec2(15.0, 30.0) * unit / iResolution.xy : vec2(at.x * 0.03 + from.x, at.y);
        }
        at.x = abs(fract(at.x * 0.5 + 0.5) * 2.0 - 1.0);                         // mirror past the sides, so no edge shows
        vec3 c = vec3(scr(vec2(sat(at.x + split), at.y)).r, scr(at).g, scr(vec2(sat(at.x - split), at.y)).b);
        vec2 m = at * screen_;
        float wideOf = split * 1.6;
        vec3 sign_ = vec3(glitch_sign(m + vec2(wideOf, 0.0), screen_, level, slow), glitch_sign(m, screen_, level, slow), glitch_sign(m - vec2(wideOf, 0.0), screen_, level, slow));
        c = c * 0.75 + sign_ * mix(ours, vec3(1.0), 0.35);
        // Ghost of the picture, a little to the side, in cyan and red.
        float ghost = dot(scr(vec2(sat(at.x + 0.035 + split * 2.0), at.y)), vec3(0.33));
        c += (ghost - 0.25) * vec3(-0.10, 0.16, 0.18) * (0.25 + fit) * p_split;
        if (broken > 0.5) {
            c = floor(c * 5.0 + 0.5) / 5.0;
            if (kind > 0.80) c = mix(c.brg, glitch_hue(kind * 7.0 - 5.6), 0.55);
            else if (kind > 0.68) c = 1.0 - c;
        }
        c = mix(c, c * 0.35 + barHue * 0.85, bar * 0.80);
        c = mix(c, vec3(snow) * vec3(0.92, 1.0, 1.05), band * 0.80);
        c = mix(c, vec3(1.0), seam * 0.6);
        c *= 0.90 + 0.10 * scan;
        c += ripple * 0.05 * vec3(0.7, 1.0, 1.0);
        c *= 1.0 - 0.28 * smoothstep(0.65, 1.2, edge(uv));
        fragColor = vec4(sat(c), 1.0);
        return;
    }
    // Over other apps the picture cannot be moved, so the pieces of broken signal are laid on top of it.
    vec3 col = vec3(0.0);
    float a = 0.05 + 0.07 * (1.0 - scan);
    vec2 m = vec2(uv.x + move, uv.y) * screen_;
    float left_ = glitch_sign(m + vec2(split * 1.6, 0.0), screen_, level, slow), right_ = glitch_sign(m - vec2(split * 1.6, 0.0), screen_, level, slow);
    float most = max(left_, right_);
    col = mix(col, mix(vec3(0.5 * (left_ + right_)), vec3(left_, right_, right_), 0.75) / max(most, 0.001) * mix(ours, vec3(1.0), 0.35), smoothstep(0.0, 0.10, most));
    a = max(a, most * 0.75);
    // Torn strips: a pair of colour fringes with a dim slab between them.
    float strip = smoothstep(0.004, 0.02, abs(tear));
    float phase = fract(uv.x * 1.3 + tear * 9.0 + hash(vec2(row, tick)) );
    vec3 fringe = tear > 0.0 ? vec3(0.0, 0.95, 0.95) : vec3(1.0, 0.05, 0.42);
    float lip = smoothstep(0.10, 0.0, phase) + smoothstep(0.86, 1.0, phase);
    col = mix(col, mix(vec3(0.02, 0.02, 0.05), fringe, sat(lip)), strip);
    a = mix(a, 0.22 + 0.55 * sat(lip), strip);
    if (broken > 0.5) {
        vec3 tile = kind > 0.55 ? glitch_hue(fract(kind * 7.0)) : vec3(0.05 + 0.75 * step(0.32, kind));
        tile *= 0.65 + 0.35 * step(0.5, fract(inner.y * 3.0));
        col = tile; a = 0.62;
    }
    col = mix(col, barHue, bar); a = max(a, bar * 0.72);
    col = mix(col, vec3(snow), band); a = max(a, band * 0.70);
    float lineOf = ripple * 0.16;
    col = mix(col, vec3(0.75, 1.0, 1.0), sat(lineOf / max(a, 0.05)) * (1.0 - band)); a = max(a, lineOf);
    fragColor = vec4(sat(col), sat(a) * uStrength);
}
