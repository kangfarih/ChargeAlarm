uniform int   p_lights; // @label("Light") @options("Bulb and torch", "Bulb", "Torch") @default(0)
uniform float p_fail;   // @label("Flicker") @range(0.0, 1.0) @default(0.6)
uniform float p_swing;  // @label("Swing") @range(0.0, 2.0) @default(1.0)
uniform float p_dark;   // @label("Darkness") @range(0.5, 1.0) @default(0.94)
uniform float p_dust;   // @label("Dust in the light") @range(0.0, 1.5) @default(1.0)
uniform vec3  p_warm;   // @label("Bulb colour") @color @default(1.0, 0.68, 0.34)

// The power, over and over: it holds, stutters, goes out for a while, and stutters back.
// x: how bright the bulb is, y: how hot its wire still glows, z: how bright the torch is.
vec3 lightsout_power(float t, float fail, int lights) {
    if (lights == 2) return vec3(0.0, 0.0, smoothstep(0.3, 0.5, t));
    float out_ = lights == 1 ? 1.8 : 6.0;                      // how long it stays dark
    float turn = 8.0 + out_, f = mod(t, turn);
    float jump = hash(vec2(floor(t * 19.0), 3.0));
    float dip = 1.0 - fail * 0.55 * step(0.86, hash(vec2(floor(t * 9.0), 7.0))) * jump;
    float bad = smoothstep(0.35, 0.60, jump) * (0.35 + 0.65 * hash(vec2(floor(t * 19.0), 5.0)));
    float bulb = dip, wire = 1.0, torch = 0.0;
    if (f > 5.0 && f < 6.5) bulb = mix(dip, bad, 0.35 + 0.65 * fail);
    if (f >= 6.5 && f < 6.5 + out_) {
        float gone = f - 6.5;
        bulb = 0.0;
        wire = exp(-gone * 2.2);
        float click = hash(vec2(floor(t * 23.0), 9.0));
        torch = smoothstep(1.0, 1.04, gone) * smoothstep(out_ - 0.1, out_ - 0.16, gone) * (gone < 1.35 ? step(0.4, click) : 1.0);
    }
    if (f >= 6.5 + out_ && f < 7.4 + out_) { bulb = bad * 0.9; wire = 0.5 + 0.5 * bulb; }
    return vec3(bulb, wire, lights == 1 ? 0.0 : torch);
}

// An old brick wall. xy: which way it leans, z: how light it is, w: how much of it is mortar.
vec4 lightsout_wall(vec2 p) {
    vec2 size = vec2(0.205, 0.078);
    float row = floor(p.y / size.y);
    vec2 at = vec2(p.x / size.x + 0.5 * mod(row, 2.0) + 0.06 * hash(vec2(row, 2.0)), p.y / size.y);
    vec2 id = vec2(floor(at.x), row), f = (fract(at) - 0.5) * size;
    float rough = vnoise(p * 62.0), grain = vnoise(p * 190.0);
    vec2 d = 0.5 * size - abs(f) + (vnoise(p * 34.0) - 0.5) * 0.010;
    float in_ = min(d.x, d.y);
    float brick = smoothstep(0.0045, 0.0085, in_);
    // Its edges are round, and every brick sits a little crooked.
    vec2 lean = d.x < d.y ? vec2(sign(f.x), 0.0) : vec2(0.0, sign(f.y));
    lean *= smoothstep(0.0165, 0.0045, in_) * step(0.0025, in_) * 0.85;
    lean += (hash2(id) - 0.5) * 0.22 * brick;
    lean += vec2(rough - 0.5, vnoise(p * 62.0 + 31.0) - 0.5) * 0.65 + (grain - 0.5) * 0.35;
    float tone = 0.60 + 0.55 * hash(id + 5.0) - 0.30 * step(0.86, hash(id + 8.0));
    tone *= 0.72 + 0.35 * rough + 0.25 * grain;
    return vec4(lean, tone, 1.0 - brick);
}

// Motes of dust drifting through the light.
float lightsout_dust(vec2 p, float t) {
    float d = 0.0;
    for (int i = 0; i < 3; i++) {
        float k = float(i), size = 9.0 + 5.0 * k;
        vec2 q = p * size + vec2(sin(t * 0.23 + k * 2.0) * 0.8 + t * 0.07 * (k - 1.0), t * (0.10 + 0.05 * k)) + k * 17.0;
        vec2 id = floor(q), h = hash2(id);
        vec2 f = fract(q) - 0.5 - 0.32 * vec2(sin(t * 0.7 + h.x * 6.28), cos(t * 0.5 + h.y * 6.28));
        float r = 0.020 + 0.045 * h.x * h.x;
        d += smoothstep(r, 0.0, length(f)) * step(0.55, h.y) * (0.45 + 0.55 * sin(t * 1.3 + h.y * 40.0));
    }
    return max(d, 0.0);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y), t = iTime;
    vec2 screen_ = iResolution.xy / unit, p = uv * screen_;
    vec3 power = lightsout_power(t, p_fail, p_lights);

    // The bulb hangs on its cord from above the screen, over the alarm's words.
    float long_ = 0.52, angle = p_swing * (0.150 * sin(t * 2.05) + 0.030 * sin(t * 1.31 + 1.0));
    vec2 pivot = vec2(0.5 * screen_.x, -0.13);
    vec2 bulbAt = pivot + long_ * vec2(sin(angle), cos(angle));
    vec2 q = p - pivot;
    q = vec2(q.x * cos(angle) - q.y * sin(angle), q.x * sin(angle) + q.y * cos(angle));   // x: beside the cord, y: along it
    vec2 b = q - vec2(0.0, long_);

    // The torch follows the pointer, and trembles in the hand.
    vec2 spot = vec2(iMouse.x, iResolution.y - iMouse.y) / unit;
    spot += vec2(vnoise(vec2(t * 0.9, 1.0)) - 0.5, vnoise(vec2(t * 0.9, 9.0)) - 0.5) * 0.09;
    vec2 beam = p - spot;
    float ring = length(beam * vec2(1.0, 0.94));
    float cone = smoothstep(0.37, 0.27, ring) * (0.62 + 0.38 * smoothstep(0.20, 0.0, ring) + 0.10 * smoothstep(0.03, 0.0, abs(ring - 0.235)));
    cone = cone * power.z + 0.05 * power.z * exp(-ring * 2.2);

    // Light on the wall: the bulb hangs a hand's width in front of it, the torch comes from low down in front.
    vec4 wall = lightsout_wall(p);
    vec3 face = normalize(vec3(wall.xy, 1.0));
    vec3 toBulb = vec3(bulbAt - p, 0.17);
    float far_ = dot(toBulb, toBulb);
    float lit = max(dot(face, normalize(toBulb)), 0.0) * 0.105 / (far_ + 0.055) * power.x;
    vec3 toTorch = normalize(vec3(vec2(0.35, 0.75) - beam * 0.4, 1.35));
    float lamp = max(dot(face, toTorch), 0.0) * cone * 1.15;
    vec3 cold = vec3(0.86, 0.94, 1.0);
    vec3 paint_ = mix(vec3(0.47, 0.185, 0.125), vec3(0.36, 0.33, 0.30), wall.w) * wall.z;
    float night = 0.075 * (1.0 - 0.6 * wall.w);                                   // never quite black
    vec3 light = p_warm * lit * 1.75 + cold * lamp + vec3(0.30, 0.42, 0.75) * night;

    // The bulb: glass like a pear, a brass cap, the cord, and the wire inside.
    float glassR = length(b) - 0.060;
    float neck = max(abs(b.x) - 0.027 - 0.016 * smoothstep(-0.085, -0.035, b.y), abs(b.y + 0.060) - 0.034);
    float blend = sat(0.5 + 0.5 * (neck - glassR) / 0.022);
    float pear = mix(neck, glassR, blend) - 0.022 * blend * (1.0 - blend);
    float px = 1.5 / unit;
    float glass = smoothstep(px, -px, pear);
    vec2 capAt = abs(b - vec2(0.0, -0.113)) - vec2(0.024, 0.027);
    float cap = smoothstep(px, -px, max(capAt.x, capAt.y) - 0.003);
    float cord = smoothstep(px, -px, abs(b.x) - 0.0032) * step(b.y, -0.13);
    float zig = abs(b.y + 0.004 - 0.010 * sin(b.x * 330.0) * step(abs(b.x), 0.024));
    float wire = smoothstep(0.0030, 0.0008, zig * 0.45) * smoothstep(0.027, 0.024, abs(b.x));
    float legs = smoothstep(0.0022, 0.0008, abs(abs(b.x) - 0.024 + 0.45 * max(-b.y - 0.004, 0.0) * 0.4)) * step(b.y, -0.003) * step(-0.080, b.y);
    float rim = smoothstep(-0.013, -0.001, pear) * glass;
    float glint = smoothstep(0.012, 0.004, length((b - vec2(-0.027, -0.024)) * vec2(1.0, 0.55)));
    float halo = power.x * (0.55 * exp(-max(pear, 0.0) * 15.0) + 0.20 * exp(-max(pear, 0.0) * 4.2));
    vec3 hot = mix(p_warm, vec3(1.0, 0.97, 0.88), 0.75);

    float motes = lightsout_dust(p, t) * p_dust;
    float dustLit = motes * (min(lit, 0.9) * 0.55 + cone * 0.40);

    // The things drawn in front of the wall, and how much they hide it.
    float metal = 0.35 + 0.65 * smoothstep(0.026, 0.0, abs(b.x + 0.008));
    metal *= 0.65 + 0.35 * sin(b.y * 760.0);
    vec3 thing = vec3(0.02);
    thing = mix(thing, vec3(0.55, 0.42, 0.22) * metal * (0.08 + 0.70 * power.x + 0.12 * cone), cap);
    float solid = max(cap, cord);
    vec3 inGlass = hot * power.x * (0.62 + 0.55 * exp(-length(b) * 26.0));
    inGlass += (wire * mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.95, 0.80), sat(power.y * 1.4 - 0.4)) * (0.10 + 1.5 * power.y));
    inGlass += vec3(0.30, 0.34, 0.40) * (rim * 0.30 + glint * 0.45 + legs * 0.10) * (0.35 + power.x + cone);
    float inside = glass * sat(0.22 * rim + power.x * 0.92 + wire * power.y + glint * 0.30);

    if (uLive > 0.5) {
        vec3 c = paint_ * light * 1.55;
        c = mix(c, scr(uv) * 0.12, 0.10);
        c *= mix(1.25, 0.95, (p_dark - 0.5) * 2.0);
        c = mix(c, thing, solid);
        c = c * (1.0 - 0.5 * glass * power.x) + inGlass * glass;
        c += p_warm * halo + mix(p_warm, cold, sat(cone * 2.0)) * dustLit;
        c *= 1.0 - 0.35 * smoothstep(0.7, 1.25, edge(uv)) * (1.0 - 0.6 * sat(cone));
        c += (hash(fragCoord + fract(t * 7.1) * 50.0) - 0.5) * 0.012;
        fragColor = vec4(sat(c), 1.0);
        return;
    }
    // Over other apps: the dark lies on the screen, and the light makes a hole in it.
    lit = 0.17 / sqrt(far_) * 0.105 / (far_ + 0.055) * power.x;                   // the screen is flat, it has no bricks
    float open_ = sat(lit * 1.5 + 0.10 * power.x + cone * 0.95);
    float a = p_dark * smoothstep(0.0, 1.2, t) * (1.0 - open_);
    vec3 col = vec3(0.004, 0.005, 0.014);
    float tintA = 0.16 * sat(lit) + 0.04 * cone;
    vec3 add = p_warm * 0.16 * sat(lit) + cold * 0.04 * cone;
    vec3 sum = col * a * (1.0 - tintA) + add;                                     // premultiplied from here on
    float all = a + tintA * (1.0 - a);
    sum = mix(sum, thing, solid); all = mix(all, 1.0, solid);
    sum = sum * (1.0 - inside) + inGlass * glass; all = max(all, inside);
    vec3 more = p_warm * halo + mix(p_warm, cold, sat(cone * 2.0)) * dustLit;
    sum += more; all = max(all, sat(max(more.r, more.b)));
    fragColor = vec4(sat(sum / max(all, 0.001)), sat(all));
}
