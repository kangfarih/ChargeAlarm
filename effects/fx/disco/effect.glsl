vec3 discoTint(float k) {
    return sat(0.55 + 0.45 * cos(6.28318 * (k + vec3(0.0, 0.33, 0.67))));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / max(iResolution.x, 1.0);
    vec2 p = vec2(uv.x, uv.y * tall);
    vec2 c = vec2(0.5, 0.39);
    float size = 0.185;
    vec2 l = (p - c) / size;
    float r = length(l);
    float floorY = tall * 0.695;
    float beatPhase = fract(iTime * 2.0);               // 120 BPM
    float beat = exp(-beatPhase * 4.2);
    float beatNow = floor(iTime * 2.0);

    // Deep velvety club backdrop (keeps text crisp and readable)
    vec3 col = mix(vec3(0.03, 0.01, 0.09), vec3(0.09, 0.015, 0.16), smoothstep(0.0, floorY, p.y));

    // Volumetric hazy glow behind the mirror ball
    col += mix(vec3(0.35, 0.10, 0.55), vec3(0.15, 0.35, 0.65), 0.5 + 0.5 * sin(iTime * 0.4))
           * (0.28 + 0.18 * beat) * exp(-max(r - 0.6, 0.0) * 1.45) * smoothstep(floorY + 0.08, floorY - 0.05, p.y);

    // Two sweeping ceiling stage spotlights (left & right corners)
    if (p.y < floorY + 0.02) {
        for (int s = 0; s < 2; s++) {
            float fs = float(s);
            vec2 origin = vec2(fs < 0.5 ? 0.06 : 0.94, -0.05);
            vec2 rel = p - origin;
            float dist = length(rel);
            float sweep = (fs < 0.5 ? 0.98 : 2.16) + sin(iTime * (0.55 + fs * 0.17) + fs * 2.1) * 0.36;
            float ang = atan(rel.y, rel.x);
            float angDiff = abs(ang - sweep);
            float cone = exp(-angDiff * angDiff * 42.0) * exp(-dist * 0.55);
            vec3 sCol = fs < 0.5 ? vec3(0.25, 0.65, 1.0) : vec3(1.0, 0.25, 0.72);
            col += sCol * cone * (0.26 + 0.18 * beat);
        }
    }

    // Soft rotating light rays fanning from the mirror ball
    float a = atan(l.y, l.x) / 6.28318;
    float rayMask = exp(-max(r - 0.95, 0.0) * 0.48) * smoothstep(0.65, 1.15, r);
    for (int i = 0; i < 2; i++) {
        float k = float(i);
        float count = k < 0.5 ? 10.0 : 7.0;
        float speed = (k < 0.5 ? 1.0 : -1.0) * iTime * (k < 0.5 ? 0.028 : 0.021);
        float way = (a + speed + 2.0) * count;
        float id = mod(floor(way), count);
        float frac = abs(fract(way) - 0.5);
        float beam = exp(-frac * frac * 55.0);
        col += discoTint(id * 0.19 + k * 0.43 + iTime * 0.03) * beam * rayMask * (0.22 + 0.18 * beat);
    }

    // Reflected mirror-ball bokeh dots sweeping across the back wall (curved sphere projection)
    if (p.y < floorY) {
        vec2 wp = (p - vec2(0.5, floorY * 0.48));
        float curve = 1.0 + dot(wp, wp) * 1.4;
        vec2 g = vec2(wp.x * curve + iTime * 0.14, wp.y * curve) * 7.8;
        g.x += 0.5 * mod(floor(g.y), 2.0);
        vec2 cell = floor(g);
        vec2 cellUv = fract(g) - 0.5;
        float ch = hash(cell);
        float ch2 = hash(cell + 7.3);
        float dotSize = 0.08 + 0.11 * ch2;
        vec2 jitter = (hash2(cell + 13.1) - 0.5) * 0.24;
        float dDot = length((cellUv - jitter) * vec2(1.0, 1.18));
        float spot = smoothstep(dotSize + 0.07, dotSize * 0.35, dDot) * step(0.46, ch);
        float wallFade = smoothstep(floorY, floorY - 0.22, p.y) * smoothstep(0.0, 0.16, p.x) * smoothstep(1.0, 0.84, p.x);
        float pulse = 0.35 + 0.65 * pow(sat(0.5 + 0.5 * sin(iTime * 1.8 + ch * 18.0)), 2.5);
        vec3 dotCol = mix(discoTint(ch2 + iTime * 0.05), vec3(1.0), 0.25);
        col += dotCol * spot * wallFade * pulse * (0.38 + 0.28 * beat);
    }

    // Floating illuminated dust motes in the club air
    for (int m = 0; m < 14; m++) {
        float fm = float(m);
        vec2 mh = hash2(vec2(fm, 3.7));
        vec2 mp = vec2(
            fract(mh.x + iTime * (0.015 + 0.02 * mh.y) + 0.03 * sin(iTime * 0.6 + fm)),
            fract(mh.y * 0.66 - iTime * 0.008) * floorY
        );
        float md = length(p - mp);
        float twinkle = 0.4 + 0.6 * sin(iTime * 3.0 + fm * 4.3);
        col += discoTint(mh.x + iTime * 0.04) * twinkle * (0.00055 / (md * md + 0.00035));
    }

    // Glossy beat-synced LED dance floor
    if (p.y >= floorY) {
        float down = p.y - floorY;
        float z = 0.21 / (down + 0.068);
        vec2 f = vec2((p.x - 0.5) * z * 2.5 + 0.5, z * 2.3 + 0.5);
        vec2 tile = floor(f);
        vec2 fv = fract(f);
        vec2 w = abs(fv - 0.5);

        float edgeDist = max(w.x, w.y);
        float tileFill = smoothstep(0.5, 0.43, edgeDist);
        float innerRim = smoothstep(0.32, 0.44, edgeDist) * tileFill;
        float grout = 1.0 - tileFill;

        float hTile = hash(tile + beatNow * 0.37);
        float on = step(0.42, hTile);
        float pulseTile = on * (0.55 + 0.55 * beat);
        vec3 lit = discoTint(hash(tile + 5.0 + beatNow * 0.13));

        // Base acrylic panel + glowing inner rim highlight
        vec3 tileCol = lit * (0.10 + pulseTile * 0.68) + mix(lit, vec3(1.0), 0.45) * innerRim * (0.18 + pulseTile * 0.42);
        vec3 floorCol = mix(vec3(0.02, 0.008, 0.05), tileCol, tileFill);
        floorCol += vec3(0.05, 0.02, 0.10) * grout;

        // Atmospheric distance fog into horizon seam
        float depthFog = smoothstep(0.0, 0.18, down);
        floorCol = mix(vec3(0.14, 0.05, 0.24) * (0.6 + 0.4 * beat), floorCol, depthFog * 0.85 + 0.15);

        // Specular reflection of the mirror ball & spotlights on the glossy floor
        float ballReflX = exp(-sq((p.x - 0.5) * 4.2));
        float ballReflY = exp(-down * 3.8);
        vec3 reflTint = mix(vec3(0.85, 0.72, 1.0), discoTint(iTime * 0.08 + p.x * 0.6), 0.45);
        floorCol += reflTint * (0.28 + 0.22 * beat) * ballReflX * ballReflY;

        // Subtle horizon neon trim line
        floorCol += vec3(0.75, 0.35, 1.0) * 0.32 * exp(-down * 48.0) * (0.7 + 0.3 * beat);
        col = floorCol;
    }

    // Hanging cable + metallic mounting cap on top of the mirror ball
    float wire = smoothstep(0.0045, 0.0012, abs(p.x - c.x)) * step(p.y, c.y - size * 0.98);
    col = mix(col, vec3(0.55, 0.52, 0.68), wire);
    float cap = smoothstep(0.028, 0.022, abs(p.x - c.x)) * smoothstep(0.016, 0.011, abs(p.y - (c.y - size * 0.98)));
    col = mix(col, vec3(0.68, 0.66, 0.82), cap);

    // 3D mirror ball with angled facet reflections
    if (r < 1.02) {
        float rr = min(r, 1.0);
        float z = sqrt(max(1.0 - rr * rr, 0.0));
        vec3 normal = normalize(vec3(l.x, l.y, z));

        float lat = asin(clamp(l.y, -1.0, 1.0));
        float across = l.x / max(cos(lat), 0.02);
        float lon = asin(clamp(across, -1.0, 1.0)) + iTime * 0.42;

        vec2 m = vec2(lon * 7.2, lat * 7.6);
        vec2 id = floor(m);
        vec2 mv = fract(m) - 0.5;
        vec2 mw = abs(mv);
        float gap = smoothstep(0.5, 0.40, max(mw.x, mw.y));
        float bevel = smoothstep(0.34, 0.42, max(mw.x, mw.y)) * gap;

        float h = hash(id);
        float h2 = hash(id + 11.4);

        // Slight per-tile normal tilt so each mirror facet catches light differently
        vec3 facetN = normalize(normal + vec3((h - 0.5) * 0.35, (h2 - 0.5) * 0.35, 0.0));
        vec3 keyDir = normalize(vec3(-0.42, -0.52, 0.74));
        vec3 rimDir = normalize(vec3(0.55, 0.48, 0.45));
        float specKey = pow(max(dot(facetN, keyDir), 0.0), 22.0);
        float specRim = pow(max(dot(facetN, rimDir), 0.0), 10.0);

        // Color bounce from room lights & dance floor below
        vec3 envCol = mix(discoTint(h * 0.8 + iTime * 0.08), vec3(0.75, 0.82, 1.0), 0.28);
        envCol = mix(envCol, vec3(1.0, 0.35, 0.82), smoothstep(0.1, 0.9, l.y) * 0.35);

        float glint = pow(sat(0.5 + 0.5 * sin(iTime * 2.6 + h * 45.0)), 14.0);
        vec3 mirror = envCol * (0.28 + 0.72 * z);
        mirror += vec3(1.0, 0.97, 1.0) * (specKey * 1.15 + glint * 1.15);
        mirror += vec3(0.85, 0.45, 1.0) * specRim * 0.55;
        mirror += vec3(0.95, 0.92, 1.0) * bevel * 0.16;

        vec3 ballCol = mix(vec3(0.025, 0.015, 0.05), mirror, gap);
        col = mix(col, ballCol, smoothstep(1.0, 0.982, r));
    }

    // Subtle rim halo around the mirror ball
    col += vec3(0.85, 0.55, 1.0) * 0.24 * exp(-max(r - 1.0, 0.0) * 5.0) * step(1.0, r) * (0.55 + 0.55 * beat);

    // Delicate four-pointed sparkle glints on the ball
    for (int i = 0; i < 6; i++) {
        float k = float(i);
        float when = iTime * 0.95 + k * 0.41;
        vec2 h = hash2(vec2(floor(when), k + 1.3)) - 0.5;
        vec2 gp = h * 1.38;
        if (length(gp) < 0.86) {
            vec2 d = abs(l - gp);
            float on = pow(sin(fract(when) * 3.14159), 1.6);
            float star = exp(-d.x * 42.0 - d.y * 5.5) + exp(-d.y * 42.0 - d.x * 5.5);
            float core = exp(-dot(d, d) * 65.0);
            col += vec3(1.0, 0.98, 1.0) * on * (star * 0.85 + core * 0.7);
        }
    }

    // Soft tone mapping so bright glints & floor tiles stay vivid without clipping
    col = 1.0 - exp(-col * 1.25);
    col = sat(col * (0.85 + 0.22 * uStrength));
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv) * 0.42, col, 0.82), 1.0); return; }
    fragColor = vec4(col, 0.94);
}
