uniform float p_size;   // @label("Size") @range(0.6, 1.4) @default(1.0)
uniform float p_trails; // @label("Trails") @range(0.3, 2.0) @default(1.0)
uniform float p_glow;   // @label("Glow") @range(0.0, 2.0) @default(1.0)
uniform int   p_show;   // @label("Show") @options("Calm", "Full", "Finale") @default(1)
uniform float p_again;  // @label("Second bursts") @range(0.0, 1.0) @default(0.25)
// @detail("Low", "Medium", "High") @default(2)

// ---- Fireworks: shells of hundreds of thin sparks, each leaving a glittering trail behind a coloured star. ----
// Lengths are in parts of the shorter side of the screen, and y goes down.

// One of the colours real stars burn in.
vec3 fireworks_colour(float pick) {
    if (pick < 0.30) return vec3(1.0, 0.10, 0.17);
    if (pick < 0.45) return vec3(0.22, 1.0, 0.32);
    if (pick < 0.60) return vec3(0.25, 0.42, 1.0);
    if (pick < 0.74) return vec3(0.78, 0.26, 1.0);
    if (pick < 0.88) return vec3(1.0, 0.62, 0.18);
    return vec3(0.85, 0.92, 1.0);
}

// One spark: a trail and the star that leaves it. off is how far the place is from the spark's line, r how far along it.
// It flies out to reach, burns for own seconds, and its trail glitters for last seconds. room keeps its light in its slice.
vec3 fireworks_spark(float off, float r, float reach, float age, float own, float last, float room, float fine, float t, float id, float seed, float vary, vec3 ember, vec3 star) {
    float grown = 1.0 - exp(-2.7 * age), f = r / reach;
    vec3 sum = vec3(0.0);
    // The trail: each grain was left when the star came by, then glitters and dies.
    if (f > 0.0 && f < grown) {
        float since = age + log(max(1.0 - f, 1e-3)) / 2.7, row = floor(r * 190.0 + 40.0 * vary);
        float grain = hash(vec2(row, id + seed)), blink = hash(vec2(row + id * 3.0, mod(floor(t * 20.0), 61.0)));
        float left = exp(-since / (last * (0.6 + 0.8 * vary))) * smoothstep(own + 0.5, own * 0.7, age);
        float broken = mix(1.0, step(0.45, grain) * (0.35 + 1.5 * blink), sat(since * 2.5));
        sum += ember * left * broken * exp(-sq(off / fine)) * (0.35 + 0.65 * smoothstep(0.0, 0.25, f)) * (1.7 + 2.2 * exp(-since * 5.0));
    }
    // The star itself: a white-hot point in a small coloured light. It flickers before it goes out.
    float d2 = off * off + sq(r - reach * grown), burn = smoothstep(own, own * 0.72, age);
    burn *= mix(1.0, step(0.4, hash(vec2(id + seed, mod(floor(t * 24.0), 53.0)))), smoothstep(own * 0.55, own * 0.8, age));
    return sum + burn * (mix(star, vec3(1.0), 0.3) * 3.6 * exp(-d2 / sq(fine * 1.7)) + star * room * 1.5 * exp(-d2 / sq(fine * 3.6)));
}

// One layer of a shell, in slices around its middle, one spark in each. q is the place seen from the middle.
// fine is the thinnest line the screen can show, last is how long the trails glitter, in seconds.
vec3 fireworks_layer(vec2 q, float age, float many, float seed, float size, float last, float life, float fine, float t, vec3 ember, vec3 starA, vec3 starB) {
    float r = length(q), x = (atan(q.y, q.x) / 6.2831853 + 0.5) * many + hash(vec2(seed, 4.0));
    float id = mod(floor(x), many), side = fract(x);
    vec2 h = hash2(vec2(id, seed)), k = hash2(vec2(id + 0.5, seed + 31.0));
    // The shell is a ball: seen from here, most sparks end near the rim, and some fly towards the eye.
    float reach = size * sqrt(1.0 - 0.96 * h.x * h.x) * (0.9 + 0.14 * h.y);
    float off = (side - 0.32 - 0.36 * k.x) * 6.2831853 * r / many, room = smoothstep(0.0, 0.2, side) * smoothstep(1.0, 0.8, side);
    return fireworks_spark(off, r, reach, age, life * (0.75 + 0.35 * k.y), last, room, fine, t, id, seed, h.y, ember, k.y < 0.68 ? starA : starB);
}

// The shell on its way up: a bright head, and glitter falling off it. up is 0 at the ground and 1 where it bursts.
float fireworks_rise(vec2 p, vec2 from, vec2 to, float local, float rise, float seed, float fine, float t) {
    float up = (from.y - p.y) / (from.y - to.y), l = local / rise;
    float now = min(l, 1.0) * (1.6 - 0.6 * min(l, 1.0));
    if (up < 0.0 || up > now + 0.02) return 0.0;
    float bend = 0.03 * (hash(vec2(seed, 8.0)) - 0.5), x = p.x - mix(from.x, to.x, up) - bend * sin(3.1415927 * up);
    float since = max(local - rise * (1.6 - sqrt(max(2.56 - 2.4 * up, 0.0))) / 1.2, 0.0), sum = 0.0;
    for (int i = 0; i < 3; i++) {
        float y = p.y * 95.0 + float(i) * 0.37, row = floor(y);
        vec2 h = hash2(vec2(row, seed + float(i)));
        float blink = hash(vec2(row + float(i) * 9.0, mod(floor(t * 22.0), 59.0)));
        vec2 gap = vec2(x - (h.x - 0.5) * (0.004 + 0.045 * since), (fract(y) - 0.3 - 0.4 * h.y) / 95.0 * 0.6);
        sum += exp(-dot(gap, gap) / sq(fine * 1.15)) * (0.3 + 1.4 * blink) * exp(-since * (2.2 + 3.0 * h.y));
    }
    sum += 0.9 * exp(-sq(x / (fine * 1.2))) * exp(-since * 9.0) * step(up, now);
    vec2 tip = vec2(x, (up - now) * (from.y - to.y));
    return sum + (1.0 - step(1.0, l)) * (3.0 * exp(-dot(tip, tip) / sq(fine * 2.2)) + 0.25 * exp(-length(tip) / 0.012));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float fit = min(iResolution.x, iResolution.y), t = iTime;
    vec2 p = vec2(fragCoord.x, iResolution.y - fragCoord.y) / fit, area = iResolution.xy / fit;   // 0,0 is the top left
    float fine = max(0.00125, 0.8 / fit);
    vec3 col = vec3(0.0), haze = vec3(0.0);
    float turn = 4.8, rise = 1.15;

    for (int i = 0; i < 9; i++) {
        if (p_show < 2 && i >= 6) break;
        if (p_show < 1 && i >= 3) break;
        float fi = float(i), clock = t - (p_show < 1 ? 1.6 : (p_show < 2 ? 0.8 : 0.53)) * fi - 0.35 * hash(vec2(fi, 5.0));
        if (clock < 0.0) continue;
        float round = mod(floor(clock / turn), 97.0), local = fract(clock / turn) * turn;
        float seed = round * 3.0 + fi * 17.0 + 1.0;
        vec2 h = hash2(vec2(seed, 1.0)), k = hash2(vec2(seed, 2.0)), n = hash2(vec2(seed, 3.0));
        bool mine = i == 4;   // this one bursts on the ground and throws its sparks up
        // Neighbours in time go to different sides.
        float across = fract(fi * 0.38 + round * 0.618 + 0.25 * h.x);
        vec2 apex = vec2(mix(0.2, 0.8, across) * area.x, (0.15 + 0.3 * h.y) * area.y);
        vec2 from = vec2(mix(apex.x, 0.5 * area.x, 0.35) + 0.12 * (k.x - 0.5), area.y * 1.02);
        float age = local - rise;
        if (mine) { apex = vec2((0.3 + 0.4 * h.x) * area.x, area.y * 1.01); age = local - 0.2; }

        vec3 gold = vec3(1.0, 0.60, 0.30), starA = fireworks_colour(k.y), starB = fireworks_colour(fract(k.y + 0.37 + 0.3 * n.x));
        if (!mine && local < rise + 1.1) col += vec3(1.0, 0.72, 0.38) * fireworks_rise(p, from, apex, local, rise, seed, fine, t);
        if (age < 0.0) continue;

        // The kinds of shell: gold trails with coloured tips, coloured stars, a hanging gold willow, and silver.
        float size = p_size * (0.32 + 0.18 * n.y), last = 1.0, life = 2.6, fall = 0.045;
        vec3 ember = gold;
        if (mine) { size = p_size * 0.62; last = 0.6; life = 1.9; fall = 0.1; ember = mix(vec3(0.85, 0.95, 0.8), starA, 0.3); }
        else if (n.x > 0.84) { ember = vec3(0.8, 0.88, 1.0); last = 0.7; }
        else if (n.x > 0.66) { last = 1.7; life = 3.1; fall = 0.075; starA = gold; size *= 1.1; }
        else if (n.x > 0.42) { ember = mix(starA, gold, 0.25); last = 0.35; }
        else starA = fireworks_colour(k.y * 0.62);   // mostly red tips on the gold ones
        bool again = !mine && hash(vec2(seed, 6.0)) < p_again;   // its pieces burst once more
        if (again) { size = p_size * (0.3 + 0.08 * n.y); last = 0.5; life = 1.5; fall = 0.045; ember = gold; }
        last *= p_trails;

        vec2 q = p - apex;
        float far = length(q) / size, most = 0.42 * size;
        // They fall faster and faster, but never so far that the shell folds over itself.
        float drop = most * (1.0 - exp(-fall * age * age / most));
        float dying = smoothstep(3.6, 2.6, age);
        // Light on the smoke, and the flash when it opens.
        float flash = exp(-age * 9.0), lit = exp(-age * 1.3);
        haze += (mix(starA, gold, 0.6) * 0.22 * lit + vec3(1.0, 0.85, 0.65) * 0.35 * flash) * exp(-far * 2.6);
        col += vec3(1.0, 0.42, 0.2) * 0.35 * lit * exp(-sq(far / 0.055));   // the glowing middle it leaves
        col += vec3(1.0, 0.86, 0.66) * flash * (1.6 * exp(-sq(far / 0.07)) + 0.25 * exp(-far * 9.0));
        q.y -= drop * (0.25 + 1.1 * (1.0 - exp(-far * far / 1.4)));   // the sparks fall more the further they are
        if (again) {
            // Eight heavy pieces fly out. Each pops at its own moment into a small shell of one colour.
            float first = 6.2831853 * k.x;
            for (int j = 0; j < 8; j++) {
                if (far > 1.9) break;   // empty sky
                float fj = float(j);
                vec2 m = hash2(vec2(seed, 20.0 + fj));
                float a = first + (fj + 0.5 * (m.x - 0.5)) * 0.7853982, reach = size * (0.72 + 0.3 * m.y), pop = 0.8 + 0.4 * fract(m.x * 7.0 + 0.3 * fj);
                vec2 dir = vec2(cos(a), sin(a));
                if (dot(p - apex, dir) < -0.35 * size) continue;   // on the other side of the shell
                float along = dot(q, dir), off = dot(q, vec2(-dir.y, dir.x));
                if (abs(off) < 0.02 && along < reach * 1.1)
                    col += dying * (age < pop ? 1.0 : exp(-(age - pop) * 3.0)) * fireworks_spark(off, along, reach, min(age, pop), 9.0, last * 1.4, 1.0, fine * 1.35, t, fj, seed, m.y, gold, vec3(1.0, 0.8, 0.5) * step(age, pop));
                float young = age - pop;
                if (young < 0.0) continue;
                // Where the piece was when it popped, with the same fall as the rest of the shell.
                vec2 at = dir * reach * (1.0 - exp(-2.7 * pop));
                at.y += most * (1.0 - exp(-fall * pop * pop / most)) * (0.25 + 1.1 * (1.0 - exp(-dot(at, at) / (size * size) / 1.4)));
                vec2 g = p - apex - at;
                float small = p_size * (0.13 + 0.05 * m.x), near = length(g);
                if (near > small * 1.6) continue;
                col += vec3(1.0, 0.9, 0.75) * exp(-young * 12.0) * (1.8 * exp(-sq(near / 0.014)) + 0.3 * exp(-near / 0.02));
                g.y -= 0.05 * young * young / (1.0 + young) * (0.4 + 0.6 * min(near / small, 1.0));
                vec3 tint = fract(fj * 0.5) < 0.25 ? starA : starB;
                col += dying * fireworks_layer(g, young, 37.0, seed + fj * 1.7 + 0.13, small, 0.3 * p_trails, 1.5, fine, t, mix(tint, gold, 0.35), tint, tint);
                if (DETAIL > 0) col += dying * fireworks_layer(g, young, 23.0, seed + fj * 1.7 + 0.61, small * 0.8, 0.3 * p_trails, 1.5, fine, t, mix(tint, gold, 0.35), tint, vec3(1.0, 0.9, 0.8));
            }
            size *= 0.6;   // the sparks between the pieces stay small
        }
        if (length(q) > size * 1.08) continue;
        vec3 fire = fireworks_layer(q, age, 83.0, seed, size, last, life, fine, t, ember, starA, starB)
                  + fireworks_layer(q, age, 61.0, seed + 0.31, size, last, life, fine, t, ember, starA, starB);
        if (DETAIL > 0) fire += fireworks_layer(q, age, 101.0, seed + 0.57, size, last, life, fine, t, ember, starA, starB);
        if (DETAIL > 1) fire += fireworks_layer(q, age, 47.0, seed + 0.83, size * 0.86, last, life, fine, t, ember, starA, starB);
        col += fire * dying;
    }

    // Thin smoke, seen only where the fire lights it.
    float smoke = fbm(p * 4.5 + vec2(0.05 * t, -0.03 * t));
    col += haze * p_glow * (0.25 + 1.5 * smoke * smoke);
    col *= 0.8 + 0.3 * uStrength;
    col = 1.0 - exp(-col * 1.25);
    fragColor = vec4(col, 1.0);
}
