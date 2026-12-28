uniform float p_glow; // @label("Glow") @range(0.4, 1.6) @default(1.0)
// One jellyfish around (0, 0), its bell about 1 wide. x: the glow of the bell, y: the glow of the tentacles.
vec2 jellyfishBody(vec2 l, float t, float seed) {
    float beat = sin(t * 2.2 + seed * 6.28);
    float wide = 1.0 + 0.13 * beat;
    float high = 0.95 - 0.12 * beat;
    float e = length(vec2(l.x / wide, l.y / high));
    float hem = 0.12 + 0.06 * cos(l.x / wide * 15.0);              // the wavy lower edge
    float inside = smoothstep(1.0, 0.95, e) * smoothstep(hem + 0.04, hem - 0.04, l.y);
    float ribs = 0.5 + 0.5 * cos(l.x / wide / max(sqrt(max(1.0 - sq(l.y / high), 0.0)), 0.2) * 12.0);
    float bell = inside * (0.22 + 0.75 * smoothstep(0.55, 1.0, e) + 0.22 * ribs + 0.5 * exp(-sq(length(l - vec2(0.0, -0.3)) * 3.2)));
    bell += 0.22 * exp(-max(e - 1.0, 0.0) * 5.0) * smoothstep(0.7, 0.0, l.y) * (1.0 - inside);

    float strands = 0.0;
    float y = l.y - 0.05;
    if (y > 0.0 && y < 3.6 && abs(l.x) < 1.6) {
        for (int j = 0; j < 7; j++) {
            float k = float(j) - 3.0;
            float reach = 2.0 + 1.5 * hash(vec2(k, seed * 9.0));
            float x = k * 0.25 * wide * (1.0 - 0.13 * y) + sin(y * 2.6 - t * 2.4 + k * 0.9 + seed * 5.0) * 0.1 * y;
            float thick = abs(k) < 1.5 ? 16.0 : 34.0;              // the middle ones are soft and thick
            strands += exp(-abs(l.x - x) * thick) * sat(1.0 - y / reach) * smoothstep(0.0, 0.12, y);
        }
    }
    return vec2(bell, strands * 0.6);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    vec3 col = vec3(0.0);
    // Far and small ones first, near and large ones last. Each rises at its own pace and starts again below.
    for (int i = 0; i < 6; i++) {
        float k = float(i);
        float near = 0.35 + k * 0.13;
        float seed = hash(vec2(k, 4.0));
        float size = 0.23 * near + 0.02;
        float path = tall + size * 6.0;
        float way = iTime * (0.03 + 0.05 * near) + fract(k * 0.618 + 0.1) * path + 0.012 * sin(iTime * 2.2 + seed * 6.28);
        float y = tall + size * 1.5 - mod(way, path);
        float x = fract(k * 0.382 + 0.17) * 0.86 + 0.07 + 0.05 * sin(iTime * 0.35 + k * 2.0);
        vec2 body = jellyfishBody((p - vec2(x, y)) / size, iTime, seed);
        vec3 tint = mix(vec3(0.2, 0.75, 1.0), vec3(1.0, 0.4, 0.85), fract(k * 0.618));
        col += (tint * body.x + mix(tint, vec3(0.75, 0.9, 1.0), 0.35) * body.y) * (0.35 + 0.75 * near);
    }
    // Specks drifting in the water.
    vec2 g = vec2(p.x * 16.0 + sin(iTime * 0.3 + p.y * 3.0) * 0.4, p.y * 16.0 + iTime * 0.35);
    vec2 cell = floor(g);
    float speck = step(0.86, hash(cell)) * smoothstep(0.12, 0.0, length(fract(g) - 0.25 - 0.5 * hash2(cell + 2.0)));
    col += vec3(0.5, 0.8, 1.0) * speck * 0.5;
    col = sat(col * p_glow);
    float lit = sat(max(col.r, max(col.g, col.b)) * uStrength * 1.1);
    if (uLive > 0.5) {
        // Deep water: brighter near the top, with slow shafts of light.
        float shaft = vnoise(vec2((uv.x + uv.y * 0.35) * 7.0, iTime * 0.25)) * smoothstep(0.75, 0.0, uv.y);
        vec3 water = mix(vec3(0.02, 0.16, 0.3), vec3(0.0, 0.02, 0.08), smoothstep(0.0, 0.9, uv.y)) + vec3(0.03, 0.13, 0.18) * shaft;
        vec3 back = mix(scr(uv + vec2(sin(uv.y * 22.0 + iTime) * 0.006, 0.0)) * 0.35, water, 0.82);
        fragColor = vec4(sat(back + col * uStrength), 1.0); return;
    }
    fragColor = vec4(col / max(max(col.r, max(col.g, col.b)), 0.001), lit);
}
