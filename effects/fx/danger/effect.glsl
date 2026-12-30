uniform vec3  p_tint;    // @label("Colour") @color @default(1.0, 0.07, 0.04)
uniform float p_beams;   // @label("Beams") @range(0.0, 1.5) @default(1.0)
uniform float p_pulse;   // @label("Red pulse") @range(0.0, 1.5) @default(1.0)
uniform float p_haze;    // @label("Smoke in the light") @range(0.0, 1.0) @default(0.6)
uniform bool  p_stripes; // @label("Warning stripes") @default(true)

// One beam of the turning lamp, seen from below. q: from the lamp, turn: where the lamp points, 0 is to the right,
// a quarter turn is straight at you. Gives how much light is here.
float danger_beam(vec2 q, float turn) {
    float front = sin(turn);                                   // 1 when it faces you, -1 when it faces away
    vec2 aim = normalize(vec2(cos(turn), 0.62 + 0.55 * front));
    float along = dot(q, aim), off = abs(q.x * aim.y - q.y * aim.x);
    float open = 0.035 + max(along, 0.0) * mix(0.16, 0.62, smoothstep(-0.2, 1.0, front));
    float body = exp(-sq(off / open) * 1.6) * smoothstep(-0.02, 0.10, along);
    float core = exp(-sq(off / (open * 0.35)) * 1.6) * smoothstep(0.0, 0.10, along);
    return (body * 0.75 + core * 0.55) * exp(-max(along, 0.0) * 0.55) * mix(0.10, 1.0, smoothstep(-0.55, 0.65, front));
}

// Slanted stripes. Gives 1 on the bright ones.
float danger_stripe(vec2 p, float move, float px) {
    float f = abs(fract((p.x + p.y) * 7.0 - move) - 0.5);
    return smoothstep(0.25 - px * 7.0, 0.25 + px * 7.0, f);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y), px = 1.0 / unit;
    vec2 p = uv * iResolution.xy / unit;
    float wide = iResolution.x / unit, tall = iResolution.y / unit;
    vec2 lamp = vec2(0.5 * wide, 0.165);
    float turn = iTime * 2.4;
    vec2 q = p - lamp;

    // Two beams, back to back, and the flash when one of them passes over you.
    float beam = danger_beam(q, turn) + danger_beam(q, turn + 3.14159);
    float facing = abs(sin(turn)), flash = facing * facing * facing;
    float smoke = fbm(p * 2.6 + vec2(iTime * 0.10, -iTime * 0.16));
    smoke = smoothstep(0.22, 0.78, smoke);
    float light = beam * mix(1.0, 0.45 + 1.0 * smoke, p_haze) * p_beams;

    // Red light on the rim of the screen, breathing with the lamp.
    float rim = smoothstep(0.50, 1.10, edge(uv) + 0.12 * (smoke - 0.5));
    float glow = rim * (0.30 + 0.70 * flash) * p_pulse;

    vec3 hot = mix(p_tint, vec3(1.0, 0.86, 0.74), 0.72);
    float near = exp(-dot(q, q) * 26.0) * (0.35 + 0.65 * flash) * p_beams;
    vec3 shine = p_tint * (light * 0.95 + glow * 0.95 + near * 0.9) + hot * (sq(sat(light)) * 0.16 + near * near * 0.5);
    shine *= uStrength;

    // The things that are really there: the stripes, the holder and the glass.
    vec3 solid = vec3(0.0);
    float cover = 0.0;
    if (p_stripes) {
        float band = 0.058, top = p.y, low = tall - p.y;
        float at = min(top, low);
        float in_ = smoothstep(band + px, band - px, at);
        if (in_ > 0.0) {
            float on = danger_stripe(vec2(p.x, top < low ? p.y : -p.y), iTime * 0.22, px);
            float worn = 0.84 + 0.20 * vnoise(p * vec2(46.0, 90.0)) - 0.16 * smoothstep(0.62, 0.8, vnoise(p * 24.0));
            float lit = 0.62 + 0.50 * flash * exp(-abs(p.x - lamp.x) * 1.2) + 0.5 * sat(beam);
            vec3 paintCol = mix(vec3(0.045, 0.035, 0.035), vec3(1.0, 0.76, 0.04) * worn, on);
            solid = paintCol * lit * mix(vec3(1.0), vec3(1.0, 0.55, 0.45), 0.25);
            solid += vec3(0.5, 0.2, 0.12) * smoothstep(0.006, 0.0, band - at) * lit;
            cover = in_;
        }
    }
    vec2 b = vec2(abs(q.x), p.y);
    if (b.x < 0.20 && p.y < 0.30) {
        // The dome hangs from its holder: straight sides, round end.
        float r = 0.098, y = p.y - 0.085;
        float dome = length(vec2(b.x, max(y - 0.075, 0.0) * 1.05)) - r;
        float glass = smoothstep(px, -px, dome) * step(0.0, y);
        if (glass > 0.0) {
            float round_ = b.x / r;
            float ribs = 0.80 + 0.20 * cos(asin(clamp(q.x / r, -1.0, 1.0)) * 22.0);
            // The lamp inside turns round: near the front glass it is bright, behind it is dim.
            float seen = 0.0;
            for (int i = 0; i < 2; i++) {
                float a = turn + float(i) * 3.14159;
                float x = cos(a) * r * 0.72;
                float f = smoothstep(-0.7, 0.9, sin(a));
                seen += (exp(-sq((q.x - x) / 0.030)) * 1.1 + exp(-sq((q.x - x) / 0.075)) * 0.5) * exp(-sq((y - 0.075) / 0.055)) * f;
            }
            vec3 g = p_tint * (0.20 + 0.25 * (1.0 - round_ * round_)) * ribs;
            g += p_tint * seen * 0.9 * ribs + vec3(1.0, 0.90, 0.80) * sq(seen) * 0.75;
            g += vec3(1.0, 0.7, 0.65) * smoothstep(0.012, 0.0, abs(q.x + r * 0.62)) * smoothstep(0.0, 0.03, y) * smoothstep(0.11, 0.06, y) * 0.35;
            g *= 0.55 + 0.45 * smoothstep(0.0, 0.035, y);
            g += p_tint * smoothstep(0.016, 0.0, -dome) * 0.35;
            solid = mix(solid, g, glass);
            cover = max(cover, glass);
        }
        // The metal holder.
        float plate = max(b.x - 0.128 + 0.25 * max(p.y - 0.082, 0.0), p.y - 0.100);
        float metal = smoothstep(px, -px, plate);
        if (metal > 0.0) {
            float brushed = 0.9 + 0.1 * vnoise(vec2(p.x * 14.0, p.y * 420.0));
            vec3 m = vec3(0.13, 0.125, 0.135) * brushed * (0.6 + 1.1 * exp(-sq((q.x + 0.05) / 0.05)));
            m += vec3(0.34) * smoothstep(0.004, 0.0, abs(p.y - 0.080)) * 0.35;
            m += p_tint * (0.10 + 0.5 * flash) * smoothstep(0.060, 0.100, p.y);
            float screw = length(vec2(b.x - 0.100, p.y - 0.045));
            m = mix(m, vec3(0.30, 0.29, 0.30) * (0.55 + 0.45 * step(0.0028, abs(q.x * 0.8 + (p.y - 0.045) * 0.6 - sign(q.x) * 0.08))), smoothstep(0.011, 0.009, screw));
            solid = mix(solid, m, metal);
            cover = max(cover, metal);
        }
    }

    if (uLive > 0.5) {
        // The room behind goes dark, and the light that passes shows it in red.
        vec3 room = scr(uv);
        float grey = dot(room, vec3(0.3, 0.6, 0.1));
        vec3 base = room * 0.42 + p_tint * grey * (light * 1.1 + flash * 0.35 * p_pulse);
        vec3 c = mix(base + shine, solid + shine * 0.10, cover);
        fragColor = vec4(c / (1.0 + max(max(c.r, c.g), c.b) * 0.12), 1.0);
        return;
    }
    float a = sat(max(max(shine.r, shine.g), shine.b));
    vec3 c = mix(shine / max(a, 0.001), solid + shine * 0.10, cover);
    fragColor = vec4(sat(c), max(a * 0.92, cover));
}
