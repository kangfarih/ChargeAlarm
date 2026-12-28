vec3 discoTint(float k) {
    return sat(0.55 + 0.55 * cos(6.28318 * (k + vec3(0.0, 0.33, 0.67))));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    vec2 c = vec2(0.5, 0.4);
    float size = 0.19;
    vec2 l = (p - c) / size;
    float r = length(l);
    float floorY = tall * 0.7;
    float beat = exp(-fract(iTime * 2.0) * 3.5);             // 120 beats a minute
    vec3 col = mix(vec3(0.1, 0.02, 0.2), vec3(0.2, 0.03, 0.28), uv.y);

    // Beams from the ball, turning both ways.
    float a = atan(l.y, l.x) / 6.28318;
    for (int i = 0; i < 2; i++) {
        float k = float(i);
        float way = (a + (k < 0.5 ? 1.0 : -1.0) * iTime * 0.035 + 2.0) * (k < 0.5 ? 9.0 : 7.0);
        float id = mod(floor(way), k < 0.5 ? 9.0 : 7.0);
        float beam = smoothstep(0.5, 0.0, abs(fract(way) - 0.5) * 2.4);
        col += discoTint(id * 0.23 + k * 0.4) * beam * exp(-max(r - 1.0, 0.0) * 0.32) * (0.3 + 0.2 * beat);
    }
    // Spots of light sliding along the wall.
    vec2 g = vec2(p.x + 0.03 * sin(p.y * 4.0), p.y) * 6.5 + vec2(iTime * 0.55, 0.12 * sin(iTime * 0.5));
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 cell = floor(g);
    float spot = smoothstep(0.27, 0.17, length((fract(g) - 0.5) * vec2(1.0, 1.25))) * step(0.35, hash(cell));
    if (p.y < floorY) col += discoTint(hash(cell + 2.0)) * spot * (0.25 + 0.3 * sat(sin(iTime * 1.6 + hash(cell) * 6.28)));

    // The dance floor: tiles that change with the beat.
    if (p.y > floorY) {
        float down = p.y - floorY;
        float z = 0.22 / (down + 0.075);
        vec2 f = vec2((p.x - 0.5) * z * 2.6 + 0.5, z * 2.4 + 0.5);
        vec2 tile = floor(f);
        vec2 w = abs(fract(f) - 0.5);
        float gap = smoothstep(0.5, 0.42, max(w.x, w.y));
        float now = floor(iTime * 2.0);
        float on = step(0.45, hash(tile + now * 0.37));
        vec3 lit = discoTint(hash(tile + 5.0 + now * 0.11));
        col = mix(vec3(0.06, 0.01, 0.12), lit * (0.16 + on * (0.5 + 0.45 * beat)), gap);
        col *= smoothstep(-0.05, 0.16, down) * 0.8 + 0.2;
        col += vec3(0.7, 0.6, 0.9) * 0.18 * exp(-sq((p.x - 0.5) * 5.0)) * exp(-down * 3.5);
    }
    // The mirror ball and its wire.
    col = mix(col, vec3(0.5, 0.45, 0.6), smoothstep(0.004, 0.001, abs(p.x - c.x)) * step(p.y, c.y - size));
    if (r < 1.0) {
        float lat = asin(clamp(l.y, -1.0, 1.0));
        float across = l.x / max(cos(lat), 0.02);
        float lon = asin(clamp(across, -1.0, 1.0)) + iTime * 0.45;
        vec2 m = vec2(lon * 6.0, lat * 6.4);
        vec2 id = floor(m);
        vec2 w = abs(fract(m) - 0.5);
        float gap = smoothstep(0.5, 0.41, max(w.x, w.y));
        float h = hash(id);
        float glint = pow(sat(0.5 + 0.5 * sin(iTime * 2.2 + h * 40.0)), 9.0);
        float round1 = sqrt(max(1.0 - r * r, 0.0));
        vec3 mirror = mix(vec3(0.2, 0.18, 0.32), discoTint(h * 0.7 + 0.12 * iTime), 0.4 + 0.3 * hash(id + 8.0)) * (0.35 + 0.75 * round1);
        mirror += vec3(1.0, 0.96, 1.0) * (glint * 0.95 + 0.45 * exp(-dot(l - vec2(-0.35, -0.4), l - vec2(-0.35, -0.4)) * 6.0));
        col = mix(col, mirror * gap + vec3(0.03, 0.02, 0.06) * (1.0 - gap), smoothstep(1.0, 0.985, r));
    }
    col += vec3(0.9, 0.6, 1.0) * 0.22 * exp(-max(r - 1.0, 0.0) * 4.0) * step(1.0, r) * (0.6 + 0.6 * beat);
    // Four-pointed twinkles on the ball.
    for (int i = 0; i < 5; i++) {
        float k = float(i);
        float when = iTime * 0.8 + k * 0.37;
        vec2 h = hash2(vec2(floor(when), k)) - 0.5;
        vec2 d = abs(l - h * 1.35);
        float on = sin(fract(when) * 3.14159);
        col += vec3(1.0) * on * (exp(-d.x * 28.0 - d.y * 5.0) + exp(-d.y * 28.0 - d.x * 5.0));
    }
    col = sat(col * (0.8 + 0.25 * uStrength));
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv) * 0.45, col, 0.8), 1.0); return; }
    fragColor = vec4(col, 0.93);
}
