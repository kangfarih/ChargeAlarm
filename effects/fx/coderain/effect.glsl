void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 grid = vec2(22.0, floor(22.0 * tall * 0.65));
    vec2 q = uv * grid;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    float speed = 5.0 + 11.0 * hash(vec2(cell.x, 2.0));
    float length_ = 8.0 + 14.0 * hash(vec2(cell.x, 5.0));
    float head = mod(iTime * speed + hash(vec2(cell.x, 9.0)) * 60.0, grid.y + length_);
    float behind = head - cell.y;
    float tail = step(0.0, behind) * sat(1.0 - behind / length_);
    // Each glyph is a 3 by 5 pattern of blocks that changes now and then.
    vec2 bit = floor(f * vec2(4.0, 6.0));
    float change = floor(iTime * 2.0 + hash(cell) * 10.0);
    float on = step(0.5, hash(bit + cell * 13.0 + change)) * step(bit.x, 2.5) * step(bit.y, 4.5);
    float lead = step(0.0, behind) * step(behind, 1.0);
    vec3 col = mix(vec3(0.1, 0.95, 0.35), vec3(0.85, 1.0, 0.9), lead);
    float a = sat(on * tail * 1.2 * uStrength);
    if (uLive > 0.5) {
        vec3 back = scr(uv) * vec3(0.12, 0.3, 0.18);
        fragColor = vec4(mix(back, col, a), 1.0); return;
    }
    fragColor = vec4(col, a);
}
