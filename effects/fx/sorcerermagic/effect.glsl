uniform float p_sparks; // @label("Sparks") @range(0.0, 1.5) @default(1.0)
uniform float p_burn;   // @label("Burning lines") @range(0.0, 2.0) @default(1.0)
uniform float p_turn;   // @label("Turning") @range(0.0, 2.0) @default(1.0)
uniform float p_glow;   // @label("Glow") @range(0.4, 1.6) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// ---- Sorcerer magic: a burning mandala, throwing welding sparks from all along its outer line. ----
// Everything adds up to one number, the heat. The last step turns heat into red, orange, yellow and white.

// The heat of a line at distance d: a hot thread w wide, and a soft glow around it.
float sorcerermagic_line(float d, float w) { return exp(-sq(d / w)) + 0.13 * exp(-abs(d) / (w * 5.0)); }

vec2 sorcerermagic_turn(vec2 c, float a) { return vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a)); }

// Distance to a square whose corners are rad from the middle.
float sorcerermagic_square(vec2 c, float rad, float rot) {
    vec2 q = abs(sorcerermagic_turn(c, rot));
    return max(q.x, q.y) - rad * 0.7071;
}

// Distance to a star of n points on a circle of radius rad, each point joined to the one k further on.
float sorcerermagic_star(vec2 c, float n, float k, float rad, float rot) {
    float best = 1.0, away = rad * cos(3.1415927 * k / n), reach = rad * sin(3.1415927 * k / n);
    vec2 q = sorcerermagic_turn(c, rot);
    float co = cos(6.2831853 / n), si = sin(6.2831853 / n);
    for (int i = 0; i < 9; i++) {
        if (float(i) >= n) break;
        vec2 gap = vec2(q.x - away, max(abs(q.y) - reach, 0.0));
        best = min(best, dot(gap, gap));
        q = vec2(q.x * co - q.y * si, q.x * si + q.y * co);
    }
    return sqrt(best);
}

// The whole figure, about 0.47 in radius. calm is the same place with less shiver, so the small wheels stay round.
float sorcerermagic_figure(vec2 c, vec2 calm, float t) {
    float r = length(c), ang = atan(c.y, c.x);
    // Two big squares, and the ring the hot points run on.
    float m = 1.1 * sorcerermagic_line(sorcerermagic_square(c, 0.475, t * 0.1), 0.0032);
    m += 0.75 * sorcerermagic_line(sorcerermagic_square(c, 0.455, 0.785 - t * 0.13), 0.0026);
    m += 0.7 * sorcerermagic_line(r - 0.425, 0.0028);
    // Seven small wheels on a ring, each with a net of its own.
    m += 0.8 * sorcerermagic_line(r - 0.315, 0.0028);
    float slice = 6.2831853 / 7.0, along = (atan(calm.y, calm.x) - t * 0.16) / slice, id = floor(along);
    float mid = (fract(along) - 0.5) * slice;
    vec2 q = length(calm) * vec2(cos(mid), sin(mid)) - vec2(0.315, 0.0);
    q = sorcerermagic_turn(q, 0.9 * id + t * 0.3);
    float rq = length(q);
    if (rq < 0.13) {
        float wheel = 1.3 * sorcerermagic_line(rq - 0.08, 0.0025) + 0.7 * sorcerermagic_line(rq - 0.068, 0.0014)
                    + 1.2 * sorcerermagic_line(rq - 0.036, 0.0024) + 0.5 * exp(-sq(rq / 0.03));
        wheel += 0.65 * sorcerermagic_line(sorcerermagic_star(q, 9.0, 3.0, 0.068, t * 0.5), 0.0014);
        wheel += 0.65 * sorcerermagic_line(sorcerermagic_star(q, 5.0, 2.0, 0.036, -t * 0.8), 0.0014);
        m += wheel * smoothstep(0.13, 0.09, rq);
    }
    // The heart: rings, a nine-pointed star, and a band of signs.
    if (r < 0.3) {
        float heart = sorcerermagic_line(r - 0.21, 0.003) + 0.6 * sorcerermagic_line(r - 0.178, 0.0018) + 0.9 * sorcerermagic_line(r - 0.135, 0.0026);
        heart += 0.75 * sorcerermagic_line(sorcerermagic_star(c, 9.0, 4.0, 0.135, t * 0.22), 0.0018);
        heart += 0.5 * sorcerermagic_line(sorcerermagic_square(c, 0.235, t * 0.35), 0.002);
        float pos = fract(ang / 6.2831853 + t * 0.02) * 30.0, lx = fract(pos) - 0.5, ly = (r - 0.182) / 0.024;
        float h = hash(vec2(floor(pos), 3.0));
        float signs = exp(-sq((lx + 0.2 * (h - 0.5)) / 0.07)) + exp(-sq((ly - 0.2 - 0.6 * h) / 0.1)) * step(abs(lx), 0.32)
                    + exp(-sq((ly - 0.5 - lx * (h - 0.5) * 4.0) / 0.1)) * step(0.4, h) * step(abs(lx), 0.3);
        heart += 0.55 * signs * smoothstep(0.0, 0.1, ly) * smoothstep(1.0, 0.9, ly);
        m += heart * smoothstep(0.3, 0.26, r);
    }
    return m;
}

// Where the first hot point is at time t. The second one is always across from it.
float sorcerermagic_where(float t) { return -1.57 + 2.3 * t; }

// Sparks thrown off the whole outer line, in slices around the middle, the same number everywhere.
// bend is how much they swirl along with the turning ring.
float sorcerermagic_shed(vec2 c, float t, float many, float seed, float amount, float bend) {
    float far = max(length(c) - 0.375, 0.0);
    c.y -= 0.5 * far * far;   // they fall as they fly
    float r = length(c);
    far = r - 0.375;
    if (far < 0.0) return 0.0;
    float x = (atan(c.y, c.x) - bend * far / (0.5 + far)) / 6.2831853 * many, id = mod(floor(x), many);
    vec2 h = hash2(vec2(id, seed));
    // They start fast and slow down, so steps get shorter further out. e is 1 at the head and falls towards the tail.
    float ph = (far + 0.9 * far * far) * (2.2 + 1.8 * h.x) - t * (1.5 + 1.7 * h.y) + h.x * 23.0, e = fract(ph);
    vec2 k = hash2(vec2(id + 0.5, mod(floor(ph), 83.0) + seed));
    float d = (fract(x) - 0.25 - 0.5 * k.y) * 6.2831853 * r / many, lot = hash(vec2(id + seed, mod(floor(ph), 71.0)));
    float size = 0.001 + 0.002 * lot * lot * lot;   // many small specks, a few big ones
    float body = sq(smoothstep(0.92 - 0.55 * lot * lot, 1.0, e)) * smoothstep(1.0, 0.985, e);
    return step(1.0 - 0.5 * amount, k.x) * (0.25 + 1.1 * lot * lot) * body * exp(-far * (1.6 + 5.0 * h.y)) * smoothstep(0.0, 0.015, far)
        * (7.0 * exp(-sq(d / size)) + 0.45 * exp(-abs(d) / 0.007));
}

// Sparks falling far behind and close by, in columns.
float sorcerermagic_rain(vec2 c, float t, float cols, float seed) {
    vec2 g = vec2((c.x + 0.05 * c.y * (hash(vec2(seed, 2.0)) - 0.5)) * cols, c.y);
    float col = floor(g.x), h = hash(vec2(col, seed));
    float y = g.y * (1.6 + 0.8 * h) - t * (1.1 + 0.9 * h) + h * 19.0, row = floor(y);
    vec2 k = hash2(vec2(col + seed, row));
    float fx = (fract(g.x) - 0.25 - 0.5 * k.x) / cols, fy = 1.0 - fract(y);   // 0 at the lower end
    float body = smoothstep(0.0, 0.01, fy) * exp(-fy * (14.0 + 40.0 * k.x));
    return (exp(-sq(fx / 0.0019)) + 0.06 * exp(-abs(fx) / 0.006)) * body * step(0.64, k.y) * (0.5 + 0.5 * sin(t * 40.0 * k.x + 30.0 * h));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float t = iTime, fit = min(iResolution.x, iResolution.y);
    vec2 c = (uv - 0.5) * iResolution.xy / fit;
    float size0 = 0.88;   // a little room at the sides for the sparks
    float r = length(c), grow = smoothstep(0.0, 1.5, t);

    // The lines burn: they shiver, and flare up and die down along their length.
    vec2 shiver = vec2(vnoise(c * 26.0 + vec2(0.0, t * 3.0)), vnoise(c * 26.0 + vec2(41.0, t * 3.4))) - 0.5;
    shiver = 0.6 * shiver + 0.7 * (vec2(vnoise(c * 80.0 + vec2(7.0, t * 7.0)), vnoise(c * 80.0 + vec2(90.0, t * 8.0))) - 0.5);
    vec2 b = c / size0 + shiver * 0.008 * p_burn, calm = c / size0 + shiver * 0.0022 * p_burn;
    float flare = 0.45 + 1.3 * sq(vnoise(c * 9.0 + vec2(-t * 1.3, t * 1.9)));
    flare = mix(1.0, flare, sat(p_burn));

    // Two hot points draw the figure on the way round. Then they fade, and the whole of it burns alike.
    float head = sorcerermagic_where(t);
    float behind = fract((head - atan(c.y, c.x)) / 3.1415927) * 3.1415927;
    float drawn = smoothstep(0.0, 0.06, 2.3 * t - behind);
    float done = smoothstep(1.4, 2.6, t), fresh = mix(exp(-behind * 1.5), 0.36, done);
    float heat = sorcerermagic_figure(b, calm, t * p_turn) * drawn * flare * (0.9 + 1.7 * fresh);

    // Flames licking up off the ring.
    if (p_burn > 0.0 && abs(r - 0.42) < 0.14) {
        float lick = fbm(c * vec2(12.0, 9.0) + vec2(0.4 * sin(t * 0.7), t * 2.2));
        heat += p_burn * 0.6 * drawn * (0.4 + fresh) * (exp(-abs(r - 0.39) / 0.035) - 0.02) * sq(smoothstep(0.42, 0.85, lick));
    }
    vec2 hot = 0.425 * size0 * vec2(cos(head), sin(head));
    float dh = min(length(c - hot), length(c + hot));
    heat += grow * (1.0 - done) * (6.0 * exp(-sq(dh / 0.011)) + 1.3 * exp(-dh / 0.028) + 0.22 * exp(-dh / 0.11));

    // Welding sparks, off every part of the outer line that is drawn.
    float sparks = 0.0;
    if (p_sparks > 0.0) {
        sparks += sorcerermagic_shed(c, t, 150.0, 1.0, p_sparks, 0.5) + sorcerermagic_shed(c, t * 1.25, 97.0, 2.0, p_sparks, 0.9);
        if (DETAIL > 0) sparks += sorcerermagic_shed(c, t * 0.8, 211.0, 3.0, p_sparks, 0.3);
        if (DETAIL > 1) sparks += sorcerermagic_shed(c, t * 1.6, 61.0, 4.0, p_sparks, 1.3);
        sparks *= drawn;
    }
    // Then the ones that fly far. Each slows down in the air, falls, and cools from white to red.
    // One round draws two, on opposite sides.
    for (int i = 0; i < 13; i++) {
        if (DETAIL < 2 && i >= 9) break;
        if (DETAIL < 1 && i >= 5) break;
        float fi = float(i);
        float h = fract(fi * 0.618034 + 0.31), last = 0.6 + 1.1 * h;
        float turn = t / last + fract(fi * 0.754878), age = fract(turn) * last;
        vec4 k = fract(vec4(0.7549, 0.5698, 0.8192, 0.6711) * (fi + 1.0) + vec4(0.6180, 0.4142, 0.7321, 0.2361) * mod(floor(turn), 89.0));
        if (t < age || h >= p_sparks * 0.74) continue;
        float a = 6.2831853 * fract(k.w * 7.0 + fi * 0.618034), left = 1.0 - age / last;
        vec2 out1 = vec2(cos(a), sin(a)), back = vec2(out1.y, -out1.x);
        // Backwards along the ring and out, in a narrow fan with a few strays.
        float wide = k.w < 0.75 ? 0.6 : 2.4, slow = 1.0 / (1.0 + 1.3 * age);
        float push = 0.3 + 2.4 * k.y * k.y, size = sq(0.0014 + 0.002 * k.z * k.z);
        vec2 fall = vec2(0.0, 0.42 * age * age), dip = vec2(0.0, 0.84 * age);
        vec2 v1 = (out1 * 0.72 + back * 0.68 + (k.x - 0.5) * wide * (out1 - back)) * push;
        vec2 v2 = -(out1 * 0.72 + back * 0.68 + (k.z - 0.5) * wide * (out1 - back)) * push;
        float hold = 0.035 + 0.05 * k.z, glint = left * (0.55 + 0.45 * abs(2.0 * fract(t * (5.0 + 8.0 * k.x) + h) - 1.0));
        // A streak along the way it flies: bright at the head, thin at the tail.
        vec2 to = c - 0.375 * out1 - v1 * age * slow - fall, tail = (v1 * slow * slow + dip) * hold;
        float f = sat(-dot(to, tail) / (dot(tail, tail) + 1e-6)); vec2 gap = to + tail * f; float d = dot(gap, gap);
        sparks += glint * ((1.0 - 0.85 * f) * 5.0 * sq(size / (size + 0.45 * d)) + 0.25 * (1.0 - f) * sq(0.00016 / (0.00016 + d)));
        to = c + 0.375 * out1 - v2 * age * slow - fall; tail = (v2 * slow * slow + dip) * hold;
        f = sat(-dot(to, tail) / (dot(tail, tail) + 1e-6)); gap = to + tail * f; d = dot(gap, gap);
        sparks += glint * ((1.0 - 0.85 * f) * 5.0 * sq(size / (size + 0.45 * d)) + 0.25 * (1.0 - f) * sq(0.00016 / (0.00016 + d)));
    }
    // More of them raining down, and a few near the eye, out of focus.
    float below = smoothstep(-0.5, 0.35, c.y) * smoothstep(0.62, 0.2, abs(c.x) * 0.8) * grow * p_sparks;
    sparks += below * (2.4 * sorcerermagic_rain(c, t, 26.0, 1.0) + 1.3 * sorcerermagic_rain(c, t * 0.8, 43.0, 2.0) + 3.4 * sorcerermagic_rain(c, t * 1.3, 15.0, 3.0));
    float blur = 0.0;
    for (int i = 0; i < 2; i++) {
        float fi = float(i), cells = 3.2 + 2.3 * fi;
        vec2 g = c * cells + vec2(0.3 * sin(t * 0.3 + fi), -t * (0.35 + 0.2 * fi)), n = floor(g), k = hash2(n + 17.0 * fi);
        float rad = 0.07 + 0.13 * k.x, d = length(fract(g) - 0.5 - (k - 0.5) * 0.5);
        blur += smoothstep(rad, rad * 0.65, d) * (0.7 + 0.5 * smoothstep(rad * 0.5, rad, d)) * step(0.72, hash(n + 5.0 + fi)) * (0.3 + 2.2 * k.y * k.y) * (0.6 + 0.4 * sin(t * 2.0 + 20.0 * k.y));
    }
    blur *= 0.14 * grow * p_sparks * smoothstep(0.25, 0.7, r);

    // Warm light in the air around it all.
    float air = grow * p_glow * (0.17 * exp(-sq(r / 0.4)) + 0.06 * exp(-r * 1.6)) * (0.8 + 0.35 * vnoise(c * 3.0 + vec2(0.0, t * 0.4)));
    heat = heat * (0.85 + 0.35 * uStrength) + sparks + blur + air;
    vec3 fire = 1.0 - exp(-heat * vec3(3.1, 0.86, 0.2) * mix(1.0, p_glow, 0.5));

    if (uLive > 0.5) {
        // The room goes dark, and only the fire lights it.
        vec3 room = scr(uv + 0.012 * grow * shiver);
        float lum = dot(room, vec3(0.3, 0.59, 0.11));
        vec3 lit = mix(room, lum * vec3(1.0, 0.62, 0.3), 0.75) * (0.1 + 0.35 * exp(-sq(r / 0.55)));
        room = mix(room, lit, grow);
        fragColor = vec4(room * (1.0 - fire) + fire, 1.0); return;
    }
    float dark = 0.92 * grow, a = max(dark, max(fire.r, max(fire.g, fire.b)));
    fragColor = vec4(fire / max(a, 1e-3) + vec3(0.018, 0.008, 0.003) * (1.0 - fire), a);
}
