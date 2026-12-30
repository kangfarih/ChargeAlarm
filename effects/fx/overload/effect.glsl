uniform vec3  p_tint;   // @label("Colour") @color @default(0.38, 0.34, 1.0)
uniform float p_arc;    // @label("Rising arc") @range(0.0, 1.5) @default(1.0)
uniform float p_bolts;  // @label("Discharges") @range(0.0, 1.5) @default(1.0)
uniform float p_buzz;   // @label("Buzz") @range(0.0, 1.5) @default(1.0)
uniform float p_sparks; // @label("Sparks") @range(0.0, 1.5) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// Noise with straight pieces and sharp corners. -0.5 to 0.5.
float overload_zig(float x, float seed) {
    float i = floor(x);
    return mix(hash(vec2(i, seed)), hash(vec2(i + 1.0, seed)), x - i) - 0.5;
}

// A brush of discharge: threads that leave one point and split again and again, thinner every time.
// d: from the point, aim: the way it faces, fine: changes many times a second, so the threads buzz in place.
// Gives x: the hot threads, y: the light round them.
vec2 overload_brush(vec2 d, float aim, float seed, float fine, float reach, float spread, float buzz, float px) {
    float r = length(d);
    if (r > reach) return vec2(0.0);
    float k = r / reach;
    float a = mod(atan(d.y, d.x) - aim + 3.14159, 6.28318) - 3.14159;
    // The whole brush bends softly, so no thread is straight.
    a += (vnoise(vec2(k * 3.0 + seed, a * 0.45 + 7.0)) - 0.5) * 0.85 * k;
    a += (vnoise(vec2(k * 9.0 - seed, a * 0.9)) - 0.5) * 0.24 * k;
    if (abs(a) > spread * 1.5) return vec2(0.0);

    float gap = spread * 0.5;
    float id = clamp(floor(a / gap + 0.5), -2.0, 2.0);
    float at = (id + 0.36 * (hash(vec2(id, seed)) - 0.5)) * gap;
    float power = 0.45 + 0.55 * hash(vec2(id, seed + 2.0));
    float from = 0.0, to = 0.16, half_ = gap * 0.5, room = half_;
    id += 3.0;
    for (int i = 0; i < 6; i++) {
        float ramp = sat((k - from) / (to - from));
        if (i > 0) {
            // Two ways on: take the one on this side. One of them is usually the weaker.
            float way = a > at ? 1.0 : -1.0;
            id = id * 2.0 + (way > 0.0 ? 1.0 : 0.0);
            float h = hash(vec2(id, seed + 5.0));
            room = mix(half_, half_ * 0.58, ramp);
            half_ *= 0.58;
            at += way * half_ * (0.6 + 0.45 * h) * ramp;
            power *= mix(1.0, h > 0.55 ? 0.95 : 0.55, ramp);
            if (hash(vec2(id, seed + 8.0)) < 0.2) power *= 1.0 - ramp;      // this thread dies out here
        }
        if (k < to || i == 5) {
            float ends = min(1.0, min(ramp, i == 5 ? 1.0 : 1.0 - ramp) * 4.0);
            float jag = overload_zig(k * 21.0, id + seed) * 0.030 + overload_zig(k * 58.0, id + seed + fine) * 0.016 * buzz
                      + overload_zig(k * 150.0, id + fine * 1.7) * 0.006 * buzz;
            at += clamp(jag * ends / max(k, 0.05), -0.6 * half_, 0.6 * half_);      // never into the next thread
            break;
        }
        from = to;
        to += 0.12 + 0.05 * float(i);
    }
    float off = abs(a - at) * r * 0.85;
    float tip = 1.0 - k;
    float w = 0.0019 * power * (0.25 + 0.75 * tip) * (0.6 + 0.8 * reach);
    float bright = power * smoothstep(0.0, 0.35, tip);
    float core = smoothstep(w + px * 1.3, w * 0.3, off) * bright;
    float glow = (0.0011 / (off + 0.0022) * exp(-off * 60.0) + 0.16 * exp(-off * 45.0)) * bright;
    glow *= smoothstep(1.2, 0.3, abs(a - at) / max(room, 0.001));           // no seams between two threads
    glow += 0.30 * exp(-k * 4.5) * tip * smoothstep(1.5, 0.7, abs(a) / spread);                                  // haze round the root
    return vec2(core, glow);
}

// The height of the rising arc above its ends at x (0 to 1 across), with hot gas pulling it about.
float overload_arc(float x, float wide, float t, float seed, float up, float buzz) {
    float bow = 4.0 * x * (1.0 - x);
    float q = x * wide * 2.1;
    float w = (vnoise(vec2(q * 3.0 + seed, t * 1.6)) - 0.5) * 0.13 + (vnoise(vec2(q * 8.0 - t * 0.8, seed + t * 2.6)) - 0.5) * 0.055
            + (vnoise(vec2(q * 22.0, seed - t * 7.0)) - 0.5) * 0.018 * buzz + (vnoise(vec2(q * 60.0, seed + t * 17.0)) - 0.5) * 0.005 * buzz;
    return bow * (0.03 + 0.13 * up) + w * (0.35 + 0.9 * up) * min(1.0, bow * 2.2);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float asp = iResolution.x / iResolution.y, px = max(1.0 / iResolution.y, 0.0005);
    vec2 p = vec2(uv.x * asp, uv.y);
    float t = iTime + 0.5;

    // One round: an arc lights at the bottom, climbs on its own heat, stretches and snaps. Then it all lets go.
    float round_ = floor(t / 2.8), since = t - round_ * 2.8;
    float rise = sat(since / 2.35), climb = pow(rise, 1.5);
    float line = 1.02 - 0.40 * climb;                                       // how high its two ends are
    float snap = smoothstep(0.90, 1.0, rise);
    float burst = since - 0.02;                                              // time since the last one snapped
    float tick = floor(t * 17.0), fine = mod(tick, 61.0) * 1.37;
    float hum = 0.80 + 0.20 * hash(vec2(tick, 3.0));

    float core = 0.0, glow = 0.0;

    // The rising arc: a white-hot thread in a violet sheath, with a weaker one twisting round it.
    float x = uv.x, pull = 0.0;
    if (p_arc > 0.0 && p.y > line - 0.44 && p.y < line + 0.24) {
        for (int i = 0; i < 3; i++) {
            if (DETAIL < 1 && i > 0) break;
            float fi = float(i), seed = mod(round_, 53.0) * 3.1 + fi * 1.7 * climb + fi * 0.13;
            float y = line - overload_arc(x, asp, t, seed, climb, p_buzz);
            float y2 = line - overload_arc(x + 0.004, asp, t, seed, climb, p_buzz);
            float slope = (y2 - y) / (0.004 * asp);
            float off = abs(p.y - y) / sqrt(1.0 + slope * slope);
            // The light round it follows the arc's broad shape, or it would come out in stripes.
            float broad = (line - overload_arc(x + 0.06, asp, t, seed, climb, 0.0) - line + overload_arc(x - 0.06, asp, t, seed, climb, 0.0)) / (0.12 * asp);
            float away = abs(p.y - y) / sqrt(1.0 + broad * broad);
            // It pinches and thins as it stretches, and tears open in the middle.
            float torn = smoothstep(snap * 0.55 - 0.05, snap * 0.55 + 0.02, abs(x - 0.5) + 0.03 * vnoise(vec2(x * 40.0, fine)));
            float amount = (i == 0 ? 1.0 : 0.42 * smoothstep(0.1, 0.5, climb)) * mix(1.0, torn, step(0.001, snap));
            amount *= (0.75 + 0.25 * vnoise(vec2(x * 9.0 - t * 5.0, fi + t * 8.0))) * smoothstep(0.0, 0.05, since) * (1.0 - snap * 0.6) * p_arc;
            float w = (i == 0 ? 0.0034 : 0.0013) * (1.0 - 0.45 * climb);
            core += smoothstep(w + px * 1.5, w * 0.2, off) * amount;
            glow += (0.0042 / (away + 0.005) * exp(-away * 22.0) + 0.30 * exp(-away * 24.0)) * smoothstep(0.23, 0.10, away) * amount * (i == 0 ? 1.0 : 0.5);
        }
    }

    // Brushes of discharge.
    for (int i = 0; i < 5; i++) {
        if (DETAIL < 1 && i > 2) break;
        float fi = float(i), aim, reach, spread, env, seed;
        vec2 at;
        if (i == 0) {
            // The big one, when the arc snaps: from the charging port, right up the screen.
            float lean = hash(vec2(round_, 11.0)) > 0.5 ? 1.0 : -1.0;
            seed = mod(round_, 71.0) * 5.3;
            at = vec2(0.5 * asp, 1.01);
            aim = -1.5708 + lean * (0.12 + 0.16 * hash(vec2(round_, 12.0)));
            reach = 0.98 * (1.0 - exp(-burst * 38.0));
            spread = 0.72;
            float again = step(0.16, burst) * exp(-max(burst - 0.16, 0.0) * 7.0) * 0.8;   // it strikes twice down the same path
            env = (exp(-burst * 11.0) + again) * 1.5 * step(0.35, round_ + since);
        } else if (i < 3) {
            // Where the arc touches the two edges.
            float left = i == 1 ? 0.0 : 1.0;
            seed = fi * 17.0 + mod(floor(t * 3.1 + fi * 0.5), 83.0) * 2.9;
            at = vec2(mix(-0.004, asp + 0.004, left), min(line, 0.995));
            aim = mix(-0.35, -2.79, left);
            reach = 0.17 + 0.10 * hash(vec2(seed, 1.0));
            spread = 1.0;
            env = (0.55 + 0.45 * hash(vec2(tick, fi))) * smoothstep(0.0, 0.1, since) * (1.0 - snap) * min(p_arc, 1.0);
        } else {
            // Loose charge jumping in from the upper edges.
            float life = 0.85, ph = t / life + fi * 0.47, n = floor(ph), f = (ph - n) * life;
            seed = fi * 23.0 + mod(n, 79.0) * 3.7;
            float left = step(0.5, fract(n * 0.5 + fi * 0.5)), h = hash(vec2(seed, 4.0));
            at = vec2(mix(-0.004, asp + 0.004, left), 0.03 + 0.52 * h);
            aim = mix(0.25, 2.89, left) + (hash(vec2(seed, 5.0)) - 0.5) * 0.9;
            reach = (0.17 + 0.17 * hash(vec2(seed, 6.0))) * (1.0 - exp(-f * 30.0));
            spread = 0.75;
            env = (exp(-f * 7.0) + 0.7 * step(0.24, f) * exp(-max(f - 0.24, 0.0) * 8.0)) * step(0.25, hash(vec2(seed, 7.0)));
        }
        env *= p_bolts * hum;
        if (env < 0.015 || reach < 0.01) continue;
        vec2 lit = overload_brush(p - at, aim, seed, fine, reach, spread, p_buzz, px);
        core += lit.x * env;
        glow += lit.y * env;
        pull += env * exp(-dot(p - at, p - at) * 900.0);
    }

    // Sparks spat out where the arc touches, and by the big discharge.
    float hot = 0.0;
    if (p.y > 0.38) {
        for (int i = 0; i < 22; i++) {
            if (DETAIL < 1 && i > 9) break;
            float fi = float(i);
            float life = 0.55 + 0.5 * hash(vec2(fi, 60.0)), start = hash(vec2(fi, 61.0));
            float ph = i < 10 ? since / life : fract(t / life + start);
            if (ph > 1.0) continue;
            float n = i < 10 ? round_ : floor(t / life + start);
            vec2 h = hash2(vec2(fi * 3.0 + 1.0, mod(n, 89.0)));
            float age = ph * life, left = mod(fi, 2.0);
            float then = 1.02 - 0.40 * pow(sat((since - age) / 2.35), 1.5);
            vec2 at = i < 10 ? vec2(0.5 * asp, 1.0) : vec2(left * asp, then);
            vec2 v = i < 10 ? vec2((h.x - 0.5) * 0.9, -0.25 - 0.6 * h.y) : vec2((1.0 - 2.0 * left) * (0.08 + 0.28 * h.x), -0.25 * h.y);
            if (i >= 10 && age > since) continue;
            at += v * age + vec2(0.0, 0.7 * age * age);
            float d = segDist(p, at, at - (v + vec2(0.0, 1.4 * age)) * 0.018);
            hot += (1.0 - ph) * (smoothstep(0.0011 + px, 0.0002, d) + 0.0006 / (d + 0.002) * exp(-d * 90.0));
        }
        hot *= p_sparks;
    }

    float flash = (exp(-burst * 12.0) + 0.6 * step(0.16, burst) * exp(-max(burst - 0.16, 0.0) * 10.0)) * step(0.35, round_ + since) * p_bolts;
    // White in the middle, the colour round it, and deeper colour far out.
    vec3 deep = p_tint * vec3(0.75, 0.55, 1.0), pale = mix(p_tint, vec3(1.0), 0.86);
    vec3 light = deep * glow * 0.75 + p_tint * glow * glow * 0.9 + pale * (core * 1.15 + pull * 0.6);
    light += vec3(1.0, 0.80, 0.58) * hot + deep * flash * 0.16;
    light *= uStrength;
    if (uLive > 0.5) {
        vec2 off = vec2(sin(t * 83.0), cos(t * 71.0)) * 0.004 * flash;
        // Near the arc the hot air bends the picture.
        off.y += (vnoise(p * 40.0 + vec2(0.0, t * 9.0)) - 0.5) * 0.008 * sat(glow);
        vec3 base = scr(uv + off) * (0.50 + 0.25 * flash);
        base += base * p_tint * glow * 1.6;
        vec3 c = base + light;
        fragColor = vec4(c / (1.0 + max(max(c.r, c.g), c.b) * 0.10), 1.0);
        return;
    }
    float a = sat(max(max(light.r, light.g), light.b));
    fragColor = vec4(sat(light / max(a, 0.001)), a);
}
