uniform int   p_glass;  // @label("Glass") @options("Jewels", "Sunset", "Sea", "Rose window") @default(0)
uniform float p_detail; // @label("Detail") @range(0.6, 1.5) @default(1.0)
uniform float p_tumble; // @label("Tumbling") @range(0.0, 2.0) @default(1.0)
uniform float p_shine;  // @label("Sparkle") @range(0.0, 1.5) @default(1.0)
uniform float p_calm;   // @label("Calm behind the words") @range(0.0, 1.0) @default(0.6)
// @detail("Low", "Medium", "High") @default(2)

// The colours of the pieces, deep like real glass with light behind it.
vec3 kaleidoscope_glass(float h, int set) {
    vec3 a, b, c, d, e;
    if (set == 1)      { a = vec3(0.95, 0.35, 0.10); b = vec3(0.85, 0.10, 0.25); c = vec3(1.00, 0.68, 0.18); d = vec3(0.45, 0.08, 0.38); e = vec3(1.00, 0.45, 0.42); }
    else if (set == 2) { a = vec3(0.02, 0.42, 0.62); b = vec3(0.05, 0.68, 0.62); c = vec3(0.05, 0.18, 0.55); d = vec3(0.45, 0.88, 0.80); e = vec3(0.10, 0.32, 0.82); }
    else if (set == 3) { a = vec3(0.10, 0.16, 0.68); b = vec3(0.72, 0.04, 0.10); c = vec3(0.95, 0.66, 0.14); d = vec3(0.06, 0.42, 0.24); e = vec3(0.34, 0.10, 0.52); }
    else               { a = vec3(0.06, 0.22, 0.72); b = vec3(0.70, 0.04, 0.26); c = vec3(0.02, 0.50, 0.42); d = vec3(0.98, 0.62, 0.16); e = vec3(0.40, 0.10, 0.66); }
    return h < 0.24 ? a : h < 0.46 ? b : h < 0.68 ? c : h < 0.80 ? d : e;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float unit = min(iResolution.x, iResolution.y), t = iTime;
    vec2 screen_ = iResolution.xy / unit;
    vec2 p = (uv - vec2(0.5, screen_.y > 1.2 ? 0.43 : 0.5)) * screen_;
    float r = length(p);

    // The tube turns slowly. Three mirrors make a triangle, and the triangle repeats in all directions.
    float turn = 0.045 * t;
    vec2 q = vec2(p.x * cos(turn) - p.y * sin(turn), p.x * sin(turn) + p.y * cos(turn)) * p_detail;
    vec2 n1 = vec2(0.0, -1.0), n2 = vec2(0.8660254, 0.5), n3 = vec2(-0.8660254, 0.5);
    float wall = 0.185, far_ = 0.0;
    q -= n1 * wall * 2.0;                                                        // a corner, where six meet, is in the middle
    for (int i = 0; i < 9; i++) {
        float d1 = max(dot(q, n1) - wall, 0.0); q -= 2.0 * d1 * n1;
        float d2 = max(dot(q, n2) - wall, 0.0); q -= 2.0 * d2 * n2;
        float d3 = max(dot(q, n3) - wall, 0.0); q -= 2.0 * d3 * n3;
        far_ += step(0.00001, d1) + step(0.00001, d2) + step(0.00001, d3);
    }
    float mirror = wall - max(dot(q, n1), max(dot(q, n2), dot(q, n3)));          // how far from the nearest mirror

    // Light from behind, and the pieces of glass that lie in it, each cut like a gem.
    float w = t * 0.21 * p_tumble;
    vec3 c = mix(kaleidoscope_glass(0.90, p_glass), kaleidoscope_glass(0.10, p_glass), 0.5 + 0.5 * sin(q.x * 6.0 + w)) * 0.55;
    float glint = 0.0;
    for (int i = 0; i < 15; i++) {
        if (DETAIL < 2 && i > 10) break;
        if (DETAIL < 1 && i > 7) break;
        float k = float(i);
        vec2 h = hash2(vec2(k, 3.0)), g = hash2(vec2(k, 11.0));
        vec2 at = vec2(sin(w * (0.55 + 0.6 * h.x) + h.y * 6.283), cos(w * (0.45 + 0.7 * h.y) + g.x * 6.283)) * vec2(0.255, 0.235);
        float size = mix(0.180, 0.048, k / 14.0) * (0.75 + 0.5 * g.y);
        float sides = 3.0 + floor(h.x * 4.99);
        float spin = w * (g.x - 0.5) * 3.2 + g.y * 6.283;
        vec2 d = q - at;
        float round_ = length(d);
        if (round_ > size * 2.05) continue;
        float slice = 6.28318 / sides, an = atan(d.y, d.x) + spin + 12.56637;
        float n = floor(an / slice), half_ = (fract(an / slice) - 0.5) * slice;
        float out_ = round_ * cos(half_) - size;                                 // below 0 is glass
        if (out_ > 0.004) continue;
        vec3 glass = kaleidoscope_glass(hash(vec2(k, 23.0)), p_glass);
        // The slanted faces round the flat top each take the light their own way as the piece turns.
        float table = smoothstep(-0.36 * size, -0.40 * size, out_);
        float face = 0.5 + 0.5 * sin((n + 0.5) * slice - spin + 0.9 + w * 1.7 + k);
        float bright = mix(0.42 + 0.95 * face * face, 0.80 + 0.35 * sin(d.x * 9.0 + d.y * 13.0 + k + w * 2.0), table);
        vec3 through = glass * bright * 1.30 + glass * glass * 0.40;
        through = mix(through, through * (c * 1.7 + 0.35), 0.45);                // what lies under it colours it
        float cover = smoothstep(0.0025, -0.0015, out_);
        float cut = exp(-abs(out_ + 0.38 * size) * 520.0) * 0.35 + exp(-abs(out_ + 0.003) * 480.0) * 0.55;
        cut += exp(-round_ * abs(sin(half_ - 0.5 * slice * sign(half_))) * 620.0) * (1.0 - table) * 0.20;
        c = mix(c, through, cover * 0.90);
        c += mix(glass, vec3(1.0, 0.95, 0.86), 0.65) * cut * cover * (0.35 + 0.65 * face);
        glint = mix(glint, pow(face, 26.0) * (1.0 - table) + cut * pow(face, 8.0) * 0.6, cover);
    }
    c += vec3(1.0, 0.96, 0.88) * glint * 0.75 * p_shine;
    // Little stars of light that travel over the glass.
    vec2 s1 = vec2(0.17 * sin(w * 2.3), 0.15 * cos(w * 1.9 + 1.0)), sd = q - s1;
    float star = exp(-abs(sd.x) * 260.0) * exp(-abs(sd.y) * 34.0) + exp(-abs(sd.y) * 260.0) * exp(-abs(sd.x) * 34.0) + exp(-dot(sd, sd) * 9000.0);
    c += vec3(1.0, 0.97, 0.90) * star * p_shine * (0.35 + 0.65 * pow(sat(0.5 + 0.5 * sin(t * 1.1)), 3.0));

    // Every mirror takes a little light, and its edge shows as a fine dark line.
    c *= 0.72 + 0.28 * smoothstep(0.0, 0.006, mirror);
    c *= pow(0.955, min(far_, 9.0));
    c *= 1.0 - 0.55 * smoothstep(0.55, 1.35, r);
    // Quieter where the words are, so they stay readable.
    vec2 words = abs(p) / vec2(0.62, 0.34);
    float quiet = p_calm * (screen_.y > 1.2 ? smoothstep(1.25, 0.55, length(words)) : 0.0);
    c = mix(c, vec3(dot(c, vec3(0.30, 0.55, 0.15))) * 0.35 + c * 0.42, quiet);
    c = c / (0.82 + 0.35 * max(c.r, max(c.g, c.b)));                             // bright glass glows, it does not burn out

    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv), sat(c), 0.90 + 0.10 * uStrength), 1.0); return; }
    fragColor = vec4(sat(c), 0.78 + 0.20 * uStrength);
}
