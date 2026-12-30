uniform float p_frost;   // @label("Frost") @range(0.3, 1.5) @default(1.0)
uniform float p_grow;    // @label("How fast it grows") @range(0.3, 2.0) @default(1.0)
uniform float p_snow;    // @label("Snow outside") @range(0.0, 1.5) @default(1.0)
uniform float p_glitter; // @label("Glitter") @range(0.0, 1.5) @default(1.0)
uniform vec3  p_tint;    // @label("Night colour") @color @default(0.16, 0.36, 0.62)

// Frozen: a window on a winter night. uTex0 = a photo of real frost, uTex1 = the cracks and dents of ice.
// How thick the frost of the photo is at p: its blue, since what shows between the crystals is brown and dark.
float frozen_height(vec3 c) { return sat((c.b * 1.25 - 0.35 * c.r - 0.10) * 1.75); }

// Snow falling outside, soft because the eye is on the glass.
float frozen_snow(vec2 p, float t) {
    float sum = 0.0;
    for (int i = 0; i < 4; i++) {
        float k = float(i), size = 11.0 - 2.4 * k;
        vec2 q = p * size;
        q.y -= t * (0.85 + 0.22 * k);
        q.x += 0.55 * sin(t * 0.35 + k * 1.9) + 0.35 * sin(q.y * 0.5 + k * 4.0) + t * 0.12;
        vec2 id = floor(q), h = hash2(id + k * 31.0);
        vec2 f = fract(q) - 0.5 - 0.30 * (h - 0.5) * 2.0;
        float r = 0.05 + 0.10 * h.x;
        sum += smoothstep(r, r * 0.25, length(f)) * step(0.52, hash(id + 7.0 + k)) * (0.40 + 0.18 * k);
    }
    return sum;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y), t = iTime;
    vec2 screen_ = iResolution.xy / unit, p = uv * screen_;

    // The frost, and its slope for the light. The photo is laid at two sizes, so it does not look repeated.
    // The top of the photo is bright sky, so only the rest of it is used, there and back again.
    vec2 at = vec2(p.x * 0.60 + 0.07, 0.17 + 0.80 * abs(fract(p.y * 0.55 + 0.06) * 2.0 - 1.0));
    float e = 0.0016;
    vec3 photo = texture(uTex0, at).rgb;
    float h0 = frozen_height(photo);
    float hx = frozen_height(texture(uTex0, at + vec2(e, 0.0)).rgb), hy = frozen_height(texture(uTex0, at + vec2(0.0, e)).rgb);
    float wide = frozen_height(texture(uTex0, vec2(p.y * 0.31 + 0.4, 0.2 + 0.4 * p.x)).rgb);
    vec2 slope = vec2(h0 - hx, h0 - hy);

    // It grows in from the edges, quick at first and then creeping on while the alarm is ignored. Crystals reach out
    // first where the photo has them, and the middle, where the words are, stays clear.
    vec2 side = min(uv, 1.0 - uv) * screen_;
    float border = min(side.x * 1.75, side.y * (screen_.y > 1.2 ? 0.60 : 1.2));
    vec2 corner = max(vec2(0.34, 0.60) - side, 0.0);
    border -= 1.1 * corner.x * corner.y;
    float grown = 1.0 - exp(-t * 0.42 * p_grow);
    float reach = (0.18 * grown + 0.05 * uStrength * grown) * p_frost;
    float lobes = (vnoise(p * 3.1 + 4.0) - 0.5) * 0.22 + (vnoise(p * 8.0) - 0.5) * 0.09;
    float front = (reach - border + lobes * grown) / 0.17;                       // above 0 behind the growing edge
    float thick = sat(front * 0.62 + (h0 - 0.55) * 1.15 + (wide - 0.5) * 0.35);
    thick *= smoothstep(-0.65, 0.05, front);
    float ice = smoothstep(0.02, 0.42, thick);
    float solid = smoothstep(0.55, 1.6, front);                                  // near the rim it is closed and white

    // Dents and hair cracks of the glass itself.
    vec3 dent = texture(uTex1, p * 0.55).xyz * 2.0 - 1.0;
    float crack = sat((length(dent.xy) - 0.10) * 3.2);

    // Light: a cold moon from the upper left, moving a little, and the glitter of facets that catch it.
    vec2 moon = vec2(-0.72 + 0.10 * sin(t * 0.21), -0.69);
    float shade = dot(slope, moon) * 2.4;
    float body = 0.30 + 0.62 * h0 + 0.10 * wide;
    vec3 white = mix(vec3(0.42, 0.62, 0.86), vec3(0.95, 0.985, 1.0), sat(body + shade * 0.55));
    vec3 frost = white * (0.26 + 0.60 * sat(body + shade)) + vec3(0.03, 0.07, 0.12);
    frost = mix(frost, vec3(0.72, 0.86, 0.97) * (0.42 + 0.50 * h0 + shade * 0.55), solid * 0.55);

    vec2 cell = floor(p * 210.0), h = hash2(cell);
    vec2 f = fract(p * 210.0) - 0.5;
    float facet = pow(sat(0.5 + 0.5 * sin(t * (0.6 + 1.6 * h.y) + h.x * 60.0)), 24.0);
    float spark = facet * step(0.962, hash(cell + 3.0)) * smoothstep(0.50, 0.05, length(f)) * ice * smoothstep(0.35, 0.75, h0);
    // A few of them flash like stars.
    vec2 big = p * 9.0, bid = floor(big), bh = hash2(bid + 40.0), bf = fract(big) - 0.25 - 0.5 * bh;
    float star = pow(sat(0.5 + 0.5 * sin(t * (0.5 + bh.x) + bh.y * 50.0)), 40.0) * step(0.55, hash(bid + 9.0));
    star *= exp(-abs(bf.x) * 46.0) * exp(-abs(bf.y) * 11.0) + exp(-abs(bf.y) * 46.0) * exp(-abs(bf.x) * 11.0) + 0.6 * exp(-dot(bf, bf) * 700.0);
    float glitter = (spark * 1.1 + star * smoothstep(0.0, 0.5, ice)) * p_glitter;

    if (uLive > 0.5) {
        // The night outside: dark blue, lighter low down where the snow lies, with soft far lights.
        vec2 bend = slope * 0.10 * ice + dent.xy * 0.002;
        vec2 o = p + bend, ou = o / screen_;
        vec3 night = p_tint * mix(0.20, 0.95, smoothstep(0.05, 1.05, ou.y));
        float hill = 0.71 + 0.030 * sin(ou.x * 5.0 + 1.0) + 0.016 * sin(ou.x * 11.0);
        night = mix(night, p_tint * 0.75 + vec3(0.10, 0.12, 0.14), smoothstep(hill - 0.05, hill + 0.10, ou.y) * 0.75);
        for (int i = 0; i < 7; i++) {
            float k = float(i);
            vec2 l = vec2((0.05 + 0.14 * k + 0.13 * hash(vec2(k, 2.0))) * screen_.x, (0.58 + 0.155 * hash(vec2(k, 4.0))) * screen_.y);
            float r = 0.016 + 0.040 * hash(vec2(k, 6.0)), d = length(o - l);
            float disc = smoothstep(r, r * 0.72, d) * (0.65 + 0.35 * smoothstep(r * 0.5, r * 0.9, d)) + 0.35 * exp(-d * 13.0);
            vec3 lamp = mix(vec3(1.0, 0.50, 0.14), vec3(1.0, 0.80, 0.42), hash(vec2(k, 8.0)));
            night = mix(night, lamp, sat(disc * (0.58 + 0.08 * sin(t * 1.7 + k * 2.0))));
        }
        night += vec3(0.80, 0.90, 1.0) * frozen_snow(o, t) * 0.62 * p_snow;
        night = night * 0.92 + scr(uv + bend) * 0.08;
        // A breath of thin ice over all of the glass, and its cracks.
        float haze = 0.16 * grown * (0.5 + 0.5 * wide);
        vec3 c = mix(night, vec3(0.55, 0.72, 0.88), haze);
        c += crack * vec3(0.35, 0.45, 0.55) * 0.35 * grown;
        c = mix(c, frost, ice * (0.55 + 0.45 * sat(h0 + solid)));
        // The growing tips stand up from the glass and catch a line of light.
        c += vec3(0.70, 0.88, 1.0) * smoothstep(0.02, 0.16, thick) * smoothstep(0.40, 0.18, thick) * 0.20 * h0;
        c += vec3(0.92, 0.97, 1.0) * glitter;
        c *= 1.0 - 0.10 * smoothstep(0.8, 1.3, edge(uv));
        fragColor = vec4(sat(c), 1.0);
        return;
    }
    // Over other apps: frost on the screen, thin and see-through where it is new.
    float thin = 0.13 * grown * (0.4 + 0.6 * wide) + crack * 0.16 * grown;
    float a = max(thin, ice * (0.50 + 0.48 * sat(h0 + solid)));
    vec3 col = mix(vec3(0.62, 0.80, 0.94), frost, sat(ice * 1.4));
    float snow = frozen_snow(p, t) * 0.55 * p_snow * (1.0 - ice);
    col = mix(col, vec3(0.93, 0.97, 1.0), snow / max(snow + a, 0.001)); a = a + snow * (1.0 - a);
    col += glitter; a = max(a, sat(glitter));
    fragColor = vec4(sat(col), sat(a) * (0.75 + 0.25 * uStrength));
}
