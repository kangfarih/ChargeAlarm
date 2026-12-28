uniform float p_heat; // @label("Heat") @range(0.4, 1.6) @default(1.0)
// From dark red through orange to nearly white.
vec3 lavaHeat(float h) {
    vec3 c = mix(vec3(0.2, 0.01, 0.03), vec3(0.95, 0.16, 0.03), smoothstep(0.0, 0.45, h));
    c = mix(c, vec3(1.0, 0.56, 0.08), smoothstep(0.4, 0.75, h));
    return mix(c, vec3(1.0, 0.93, 0.6), smoothstep(0.75, 1.1, h));
}
// Round, cauliflower-like billows.
float lavaPuff(vec2 p) {
    p = vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y);
    float sum = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 4; i++) {
        sum += amp * abs(vnoise(p) * 2.0 - 1.0);
        p = vec2(1.6 * p.x - 1.25 * p.y, 1.25 * p.x + 1.6 * p.y) + vec2(3.7, 1.9);
        amp *= 0.5;
    }
    return sum;
}
// Where the river's middle is on the plain, z being the distance from the viewer.
float lavaBend(float z) { return 0.2 * pow(z, 0.45) * sin(4.3 * log(z) + 2.2); }

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    float peak = tall * 0.33;
    float plain = tall * 0.585;
    float pulse = 0.82 + 0.18 * sin(iTime * 1.6) * sin(iTime * 0.7 + 1.0);
    vec2 mouth = vec2(0.5, peak);

    // Dusk: indigo above, burning orange behind the mountain.
    float dusk = p.y / plain;
    vec3 col = mix(vec3(0.07, 0.04, 0.2), vec3(0.34, 0.1, 0.36), smoothstep(0.0, 0.5, dusk));
    col = mix(col, vec3(0.86, 0.25, 0.27), smoothstep(0.4, 0.78, dusk));
    col = mix(col, vec3(1.0, 0.6, 0.24), smoothstep(0.72, 1.0, dusk));
    vec2 sg = p * 26.0;
    col += vec3(0.8, 0.8, 1.0) * step(0.95, hash(floor(sg))) * smoothstep(0.2, 0.0, length(fract(sg) - 0.5)) * smoothstep(0.4, 0.1, dusk);
    // Long evening clouds.
    float bank = fbm(vec2(p.x * 2.2 - iTime * 0.02, p.y * 8.0));
    float streak = smoothstep(0.5, 0.72, bank) * smoothstep(0.1, 0.45, dusk);
    col = mix(col, mix(vec3(0.3, 0.1, 0.36), vec3(0.72, 0.2, 0.34), smoothstep(0.55, 0.8, bank)), streak * 0.75);
    col += vec3(1.0, 0.42, 0.12) * exp(-length((p - mouth) * vec2(1.0, 0.9)) * 5.0) * 0.55 * pulse;

    // The smoke column: narrow at the crater, huge above, lit from below.
    float up = max(peak - p.y, 0.0);
    float mid = 0.5 + 0.22 * up + 0.05 * sin(up * 6.0 - iTime * 0.25) * smoothstep(0.0, 0.3, up);
    float wide = 0.035 + 0.52 * pow(up, 0.85);
    vec2 a = vec2((p.x - mid) / (0.16 + 0.42 * up), 1.9 * log(up + 0.12) - iTime * 0.16) * 1.9;
    float puff = lavaPuff(a);
    float under = lavaPuff(a + vec2(0.1, -0.16));
    float side = (p.x - mid) / wide;
    float smoke = smoothstep(1.02, 0.86, abs(side) + 0.75 * (0.42 - puff)) * smoothstep(-0.004, 0.012, peak - p.y);
    float light = sat(0.5 + 2.1 * (puff - under));
    vec3 ash = mix(vec3(0.07, 0.03, 0.13), vec3(0.42, 0.2, 0.4), light * smoothstep(0.05, 0.5, puff + 0.15));
    ash += vec3(0.55, 0.2, 0.22) * light * smoothstep(0.3, 1.0, side) * 0.6;
    ash += lavaHeat(0.6) * exp(-up * 3.4) * (0.12 + 1.15 * light) * pulse;
    col = mix(col, ash, smoke);

    // Sparks thrown out of the crater, each on its own arc.
    vec3 sparks = vec3(0.0);
    for (int i = 0; i < 26; i++) {
        float k = float(i);
        float clock = iTime * (0.4 + 0.22 * hash(vec2(k, 1.0))) + k * 0.618;
        vec2 h = hash2(vec2(floor(clock), k + 3.0));
        float f = fract(clock);
        vec2 v = vec2((h.x - 0.5) * 0.66, 0.42 + 0.66 * h.y);
        vec2 at = mouth + vec2(v.x * f, -(v.y * f - 1.2 * f * f));
        vec2 back = normalize(vec2(v.x, 2.4 * f - v.y)) * 0.016;
        float d = segDist(p, at - back, at);
        sparks += lavaHeat(1.05 - 0.7 * f) * (exp(-sq(d * (230.0 + 130.0 * h.x))) + 0.14 * exp(-d * 45.0)) * smoothstep(1.0, 0.7, f);
    }
    sparks += lavaHeat(1.0) * exp(-abs(p.x - 0.5) * (52.0 - 90.0 * up)) * smoothstep(0.17 * pulse, 0.0, up) * step(p.y, peak + 0.01);

    // Ridges far behind.
    float far = plain - 0.07 - 0.16 * vnoise(vec2(p.x * 3.6 + 1.0, 3.0)) - 0.035 * vnoise(vec2(p.x * 17.0, 6.0));
    col = mix(col, mix(vec3(0.33, 0.1, 0.3), vec3(0.55, 0.17, 0.3), smoothstep(far, plain, p.y)), smoothstep(far - 0.002, far + 0.002, p.y));

    // The mountain.
    float footZ = 7.0;
    float foot = 0.5 + lavaBend(footZ) / footZ;
    float t = (p.y - peak) / (plain + 0.05 - peak);
    if (t > -0.05) {
        float c = max(t, 0.0);
        float half_ = 0.05 + 0.24 * c + 0.42 * c * c;
        float q = (p.x - 0.5) / half_;
        // Gullies that run down and fan out; which side of each one faces the sky decides its light.
        float warp = 0.5 * fbm(vec2(q * 2.5, c * 5.0));
        float g0 = fbm(vec2(q * 4.2 + warp, c * 1.6 + 2.0));
        float g1 = fbm(vec2(q * 4.2 + warp + 0.22, c * 1.6 + 2.12));
        float face = sat(0.5 + 3.4 * (g0 - g1));
        float edge_ = abs(q) - 1.0 - 0.16 * (g0 - 0.5) - 0.05 * (vnoise(vec2(p.y * 34.0, step(0.5, p.x) * 7.0)) - 0.5);
        float lip = 0.012 * (vnoise(vec2(p.x * 60.0, 2.0)) - 0.5) - 0.012 * cos((p.x - 0.5) * 60.0);
        float rock = smoothstep(0.012, -0.012, edge_) * smoothstep(peak + lip - 0.002, peak + lip + 0.002, p.y);
        vec3 stone = mix(vec3(0.055, 0.028, 0.12), vec3(0.3, 0.13, 0.31), face * (0.35 + 0.65 * g0));
        stone += vec3(0.75, 0.24, 0.16) * smoothstep(-0.22, 0.0, edge_) * face * 0.5;      // the sky catching its edges
        stone += vec3(1.0, 0.3, 0.06) * exp(-c * 7.0) * (0.2 + 0.7 * face) * pulse;
        // One main stream and thinner ones beside it.
        float hot = 0.0;
        float near = 0.0;
        for (int i = 0; i < 6; i++) {
            float k = float(i);
            float lane = i == 0 ? 0.0 : (k - 3.0) * 0.27 + 0.1 * hash(vec2(k, 4.0));
            float end = i == 0 ? 2.0 : 0.35 + 0.5 * hash(vec2(k, 8.0));
            float x = 0.5 + lane * half_ + (0.012 + 0.03 * c) * (vnoise(vec2(c * 7.0 + k * 5.0, k)) - 0.5) * 2.4;
            if (i == 0) { x = mix(x, foot, smoothstep(0.2, 1.0, c)); }
            float thick = i == 0 ? 0.008 + 0.017 * c : 0.0048 * smoothstep(end, end * 0.3, c);
            float d = abs(p.x - x);
            float run = 0.72 + 0.5 * (vnoise(vec2(c * 26.0 / (0.6 + c) - iTime * 1.5, k * 3.0 + d * 90.0)) - 0.4);
            hot = max(hot, run * smoothstep(thick + 0.003, thick * 0.5, d) * step(c, end));
            near += exp(-max(d - thick, 0.0) * (i == 0 ? 24.0 : 52.0)) * smoothstep(end, end * 0.5, c) * (i == 0 ? 1.0 : 0.6);
        }
        stone += vec3(1.0, 0.22, 0.04) * near * (0.16 + 0.6 * face) * pulse;
        stone = mix(stone, lavaHeat(hot + 0.12), smoothstep(0.1, 0.45, hot));
        col = mix(col, stone, rock);
        col += lavaHeat(1.0) * exp(-sq((p.x - 0.5) / 0.045)) * exp(-abs(p.y - peak - 0.002) * 95.0) * pulse;
    }

    // The plain, seen in perspective, with the river winding towards the viewer.
    float d = p.y - plain;
    float shoreline = 0.02 * (vnoise(vec2(p.x * 9.0, 4.0)) - 0.5);
    float z = 0.5 / (max(d, 0.0) + 0.0714);
    vec2 w = vec2((p.x - 0.5) * z, z);
    float bend = lavaBend(z);
    float slope = (lavaBend(z + 0.02) - lavaBend(z - 0.02)) / 0.04;
    float rough = fbm(w * vec2(9.0, 7.0));
    float off = abs(w.x - bend) / sqrt(1.0 + slope * slope);
    float bank_ = 0.085 + 0.012 * z + 0.05 * (fbm(w * 7.0 + 3.0) - 0.5);
    float land = smoothstep(-0.003, 0.003, d + shoreline);
    if (land > 0.0) {
        float r1 = fbm((w + vec2(0.025, -0.03)) * vec2(9.0, 7.0));
        float face = sat(0.5 + 3.0 * (rough - r1));
        float glow = exp(-max(off - bank_, 0.0) * 13.0 / (0.6 + 0.4 * z));
        vec3 ground = mix(vec3(0.05, 0.028, 0.1), vec3(0.27, 0.13, 0.31), face * rough * 1.4);
        ground = mix(ground, vec3(0.3, 0.1, 0.24), smoothstep(2.0, 7.0, z) * 0.6);
        ground += vec3(1.0, 0.22, 0.04) * glow * (0.07 + 0.75 * face * rough) * pulse;
        // Broken into tilted plates, with small glowing cracks beside the river.
        vec2 v = voronoi(w * 8.0 + rough);
        vec2 v2 = voronoi((w + vec2(0.012, -0.014)) * 8.0 + rough);
        float tilt = sat(0.5 + 4.0 * (v2.x - v.x));
        ground *= (0.55 + 0.9 * tilt) * (0.45 + 0.55 * smoothstep(0.0, 0.12, v.y - v.x));
        ground += lavaHeat(0.5) * smoothstep(0.09, 0.0, v.y - v.x) * smoothstep(0.35, 0.95, glow) * 0.9;

        // Dark crust floating on the melt; the seams between the pieces shine.
        float across = (w.x - bend) / bank_;
        vec2 fl = vec2(w.x - bend, z + iTime * 0.07);
        vec2 wob = vec2(vnoise(fl * 14.0), vnoise(fl * 14.0 + 7.0)) * 0.5;
        vec2 big = voronoi(fl * vec2(17.0, 11.0) + wob);
        vec2 small = voronoi(fl * vec2(42.0, 30.0) + wob * 2.0);
        float seam = exp(-(big.y - big.x) * 7.5) + 0.42 * exp(-(small.y - small.x) * 6.0);
        float core = 1.0 - smoothstep(0.0, 0.85, abs(across + 0.5 * (vnoise(fl * vec2(3.0, 5.0)) - 0.5)));
        float heat = 0.06 + 0.66 * seam + 0.42 * core * (0.2 + 1.2 * vnoise(fl * vec2(16.0, 7.0))) + 0.08 * pulse;
        vec3 melt = lavaHeat(heat);
        float river = smoothstep(bank_, bank_ * 0.9, off);
        ground = mix(ground, melt, river);
        ground += vec3(1.0, 0.4, 0.07) * exp(-abs(off - bank_ * 0.95) * 90.0 / (0.5 + 0.5 * z)) * 0.55;
        col = mix(col, ground, land);
    }

    // Low smoke lying around the foot of the mountain, parted by the river.
    vec2 m = vec2(p.x * 3.4 + iTime * 0.03, (p.y - plain) * 6.5);
    float mist = lavaPuff(m + 11.0);
    float mistLit = sat(0.5 + 2.2 * (mist - lavaPuff(m + 11.0 + vec2(0.0, -0.18))));
    float gap = smoothstep(0.1, 0.34, abs(p.x - foot));
    float layer = gap * smoothstep(0.62, 0.42, abs(p.y - plain - 0.005) / (0.09 + 0.16 * gap * abs(p.x - 0.5)) + 0.8 * (0.35 - mist) * 0.8);
    vec3 mistCol = mix(vec3(0.17, 0.08, 0.27), vec3(0.55, 0.26, 0.46), mistLit);
    mistCol += vec3(1.0, 0.35, 0.1) * exp(-abs(p.x - foot) * 6.0) * 0.4;
    col = mix(col, mistCol, layer * 0.9);

    // Dark cliffs in front, in the bottom corners, with light on their edges.
    float cx = abs(p.x - 0.5) * 2.0;
    float cliff = tall - 0.02 - 0.34 * smoothstep(0.55, 1.1, cx + 0.28 * (vnoise(vec2(p.x * 7.0, 5.0)) - 0.5)) - 0.09 * abs(vnoise(vec2(p.x * 13.0, 9.0)) - 0.5) * smoothstep(0.5, 0.8, cx) - 0.03 * abs(fract(p.x * 17.0) - 0.5) * smoothstep(0.6, 0.8, cx);
    float front = smoothstep(cliff - 0.002, cliff + 0.002, p.y) * smoothstep(0.45, 0.6, cx);
    vec3 cliffCol = mix(vec3(0.02, 0.01, 0.05), vec3(0.09, 0.04, 0.12), fbm(p * vec2(16.0, 7.0)));
    cliffCol += vec3(1.0, 0.3, 0.07) * exp(-max(p.y - cliff, 0.0) * 70.0) * 0.6 * pulse;
    col = mix(col, cliffCol, front);
    col += sparks;

    // Embers in the air.
    vec2 e = vec2(p.x * 11.0 + 0.7 * sin(p.y * 3.0 + iTime * 0.8), p.y * 9.0 + iTime * 0.8);
    vec2 ec = floor(e);
    float ember = step(0.84, hash(ec + 5.0)) * smoothstep(0.1, 0.0, length(fract(e) - 0.3 - 0.4 * hash2(ec)));
    col += vec3(1.0, 0.5, 0.12) * ember * (0.55 + 0.45 * sin(iTime * 5.0 + hash(ec) * 40.0)) * p_heat;
    col = sat(col * (0.72 + 0.28 * p_heat) * (0.85 + 0.2 * uStrength));
    if (uLive > 0.5) {
        fragColor = vec4(mix(scr(uv + vec2(0.005 * sin(p.y * 40.0 - iTime * 6.0), 0.0)), col, 0.93), 1.0); return;
    }
    fragColor = vec4(col, 0.96);
}
