const float p_coderain_speed = 1.0;
const float p_coderain_intensity = 1.0;
vec4 coderain() {
    float tall = uSize.y / uSize.x;
    vec2 grid = vec2(22.0, floor(22.0 * tall * 0.65));
    vec2 q = vUv * grid;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    float speed = 5.0 + 11.0 * hash(vec2(cell.x, 2.0));
    float length_ = 8.0 + 14.0 * hash(vec2(cell.x, 5.0));
    float head = mod((uTime * p_coderain_speed) * speed + hash(vec2(cell.x, 9.0)) * 60.0, grid.y + length_);
    float behind = head - cell.y;
    float tail = step(0.0, behind) * sat(1.0 - behind / length_);
    // Each glyph is a 3 by 5 pattern of blocks that changes now and then.
    vec2 bit = floor(f * vec2(4.0, 6.0));
    float change = floor((uTime * p_coderain_speed) * 2.0 + hash(cell) * 10.0);
    float on = step(0.5, hash(bit + cell * 13.0 + change)) * step(bit.x, 2.5) * step(bit.y, 4.5);
    float lead = step(0.0, behind) * step(behind, 1.0);
    vec3 col = mix(vec3(0.1, 0.95, 0.35), vec3(0.85, 1.0, 0.9), lead);
    float a = sat(on * tail * 1.2 * uStrength);
    if (uLive > 0.5) {
        vec3 back = scr(vUv) * vec3(0.12, 0.3, 0.18);
        return (liveOut(mix(back, col, a), 1.0) * p_coderain_intensity);
    }
    return (paint(col, a) * p_coderain_intensity);
}
