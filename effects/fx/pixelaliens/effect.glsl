// Half of each row of an 8 wide alien, as a number from 0 to 15: the bits run from its middle outwards.
// Some rows differ between the two poses, so it moves.
float pixelaliensRow(float kind, float row, float pose) {
    if (kind < 0.5) {                                        // flying saucer with running lights
        if (row < 1.0) return 0.0;
        if (row < 2.0) return 3.0;
        if (row < 3.0) return 5.0;
        if (row < 4.0) return 15.0;
        if (row < 5.0) return pose < 0.5 ? 10.0 : 5.0;
        if (row < 6.0) return 15.0;
        if (row < 7.0) return 6.0;
        return pose < 0.5 ? 4.0 : 8.0;
    }
    if (kind < 1.5) {                                        // one-eyed crab with claws
        if (row < 1.0) return pose < 0.5 ? 8.0 : 0.0;
        if (row < 2.0) return pose < 0.5 ? 11.0 : 3.0;
        if (row < 3.0) return pose < 0.5 ? 15.0 : 7.0;
        if (row < 4.0) return 14.0;
        if (row < 5.0) return pose < 0.5 ? 6.0 : 14.0;
        if (row < 6.0) return pose < 0.5 ? 7.0 : 15.0;
        if (row < 7.0) return 4.0;
        return pose < 0.5 ? 2.0 : 8.0;
    }
    if (row < 1.0) return pose < 0.5 ? 1.0 : 0.0;            // big-eyed skull with an antenna
    if (row < 2.0) return 7.0;
    if (row < 3.0) return 15.0;
    if (row < 5.0) return 9.0;
    if (row < 6.0) return 14.0;
    if (row < 7.0) return 7.0;
    return pose < 0.5 ? 5.0 : 2.0;
}
// 1 where the bit for this column (0 at the middle) is set.
float pixelaliensBit(float bits, float column) {
    return mod(floor(bits / pow(2.0, column) + 0.001), 2.0);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    float n = 72.0;                                          // big pixels across the screen
    vec2 g = vec2(uv.x, uv.y * tall) * n;
    vec2 px = floor(g);
    float rows = tall * n;
    vec3 col = vec3(0.015, 0.01, 0.05) + vec3(0.05, 0.0, 0.1) * uv.y;

    // Stars drift down, one big pixel each.
    vec2 sky = vec2(px.x, px.y - floor(iTime * 5.0));
    col += vec3(0.5, 0.55, 0.8) * step(0.988, hash(sky)) * (0.4 + 0.6 * hash(sky + 3.0));

    float pose = mod(floor(iTime * 2.0), 2.0);
    float steps = mod(floor(iTime * 2.0), 20.0);
    float shift = (steps < 10.0 ? steps : 20.0 - steps) - 5.0;
    float top = floor(rows * 0.1);
    float shipY = floor(rows * 0.73);
    float lines = clamp(floor((shipY - top - 3.0) / 12.0), 1.0, 5.0);     // fewer rows when there is less height

    // One shot at a time: pick an alien, slide under it, fire, and it bursts.
    float turn = floor(iTime / 1.5), f = fract(iTime / 1.5);
    float col0 = floor(hash(vec2(turn - 1.0, 2.0)) * 5.0), col1 = floor(hash(vec2(turn, 2.0)) * 5.0);
    float row1 = lines - 1.0 - floor(hash(vec2(turn, 9.0)) * min(lines, 3.0));
    vec2 aim = vec2(7.0 + col1 * 12.0 + shift + 4.0, top + row1 * 12.0 + 4.0);
    float ship = floor(mix(7.0 + col0 * 12.0 + 4.0, 7.0 + col1 * 12.0 + 4.0, smoothstep(0.0, 0.35, f)) + shift);

    // Up to five rows of five.
    vec2 a = vec2(px.x - 7.0 - shift, px.y - top);
    vec2 id = floor(a / 12.0);
    vec2 in1 = a - id * 12.0;
    if (id.x >= 0.0 && id.x < 5.0 && id.y >= 0.0 && id.y < lines) {
        float gone = step(0.62, f) * (abs(id.x - col1) < 0.5 && abs(id.y - row1) < 0.5 ? 1.0 : 0.0);
        if (in1.x < 8.0 && in1.y < 8.0 && gone < 0.5) {
            float kind = mod(id.y, 3.0);
            float side = in1.x < 4.0 ? 3.0 - in1.x : in1.x - 4.0;
            vec3 tint = kind < 0.5 ? vec3(1.0, 0.3, 0.75) : (kind < 1.5 ? vec3(0.3, 0.95, 1.0) : vec3(0.55, 1.0, 0.35));
            col = mix(col, tint, pixelaliensBit(pixelaliensRow(kind, in1.y, pose), side));
        }
    }
    // The burst: pixels thrown outwards.
    vec2 e = px + 0.5 - aim;
    float ring = (f - 0.62) / 0.38 * 9.0;
    float burst = step(0.62, f) * step(abs(length(e) - ring), 1.3) * step(0.45, hash(px + turn)) * step(f, 0.95);
    col = mix(col, mix(vec3(1.0, 0.95, 0.4), vec3(1.0, 0.35, 0.1), sat(ring / 9.0)), burst);
    // The bolt.
    float bolt = mix(shipY - 2.0, aim.y, sat((f - 0.38) / 0.24));
    col = mix(col, vec3(1.0, 1.0, 0.6), step(abs(px.x + 0.5 - aim.x), 0.6) * step(abs(px.y - bolt), 2.5) * step(0.38, f) * step(f, 0.62));
    // The ship.
    vec2 o = vec2(abs(px.x + 0.5 - ship), px.y - shipY);
    float hull = 0.0;
    if (o.y >= 0.0 && o.y < 6.0) hull = step(o.x, o.y < 2.0 ? 0.6 : (o.y < 3.0 ? 1.6 : (o.y < 4.0 ? 4.6 : 5.6)));
    if (o.y >= 5.0 && o.x < 2.0) hull = 0.0;
    col = mix(col, vec3(1.0, 0.85, 0.25), hull);
    col += vec3(1.0, 0.4, 0.1) * step(o.x, 1.0) * step(6.0, o.y) * step(o.y, 7.0 + 2.0 * pose) ;
    // The ground line.
    col = mix(col, vec3(0.35, 1.0, 0.45), step(abs(px.y - shipY - 11.0), 0.4));

    // An old screen: gaps between the big pixels, darker corners, a slow bright bar.
    vec2 w = abs(fract(g) - 0.5);
    col *= 1.0 - 0.45 * smoothstep(0.34, 0.5, max(w.x, w.y));
    col *= 1.0 + 0.16 * smoothstep(0.08, 0.0, abs(fract(uv.y - iTime * 0.11) - 0.5));
    col *= 1.0 - 0.45 * smoothstep(0.7, 1.25, edge(uv));
    col = sat(col * (0.85 + 0.35 * uStrength));
    if (uLive > 0.5) { fragColor = vec4(mix(scr((px + 0.5) / n / vec2(1.0, tall)) * 0.3, col, 0.85), 1.0); return; }
    fragColor = vec4(col, 0.95);
}
