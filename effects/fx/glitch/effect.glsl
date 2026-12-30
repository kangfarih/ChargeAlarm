uniform float p_burst; // @label("Bursts") @range(0.0, 1.5) @default(1.0)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, px = uv * iResolution.xy;
    float t = iTime;
    float tick = floor(t * 14.0);
    float burst = p_burst * smoothstep(0.55, 0.75, vnoise(vec2(t * 2.2, 3.0)));
    float bandH = 8.0 + 60.0 * hash(vec2(tick, 1.0));
    float row = floor(px.y / bandH);
    float tear = step(1.0 - 0.35 * burst, hash(vec2(row, tick)));
    float shift = (hash(vec2(row, tick + 5.0)) - 0.5) * 0.15 * tear;
    vec2 blk = floor(px / vec2(64, 24));
    float block = step(1.0 - 0.06 * burst, hash(blk + tick * 1.3));
    float split = (0.002 + 0.01 * burst) * (1.0 + 3.0 * tear);
    float scan = 0.04 * sin(px.y * 2.0 + t * 30.0);
    if (uLive > 0.5) {
        vec2 g = uv + vec2(shift, 0);
        if (block > 0.5) g += (hash2(blk + tick) - 0.5) * 0.05;
        vec3 base = vec3(scr(g + vec2(split, 0)).r, scr(g).g, scr(g - vec2(split, 0)).b);
        if (block > 0.5 && hash(blk + 9.0) > 0.6) base = 1.0 - base;
        base = floor(base * (8.0 - 5.0 * block)) / (8.0 - 5.0 * block) + scan;
        fragColor = vec4(base, sat(tear + block + burst * 0.4 + 0.08)); return;
    }
    float ch = floor(hash(vec2(row, tick + 3.0)) * 3.0);
    vec3 col = ch < 1.0 ? vec3(1, 0.1, 0.3) : ch < 2.0 ? vec3(0.1, 1, 0.8) : vec3(0.3, 0.4, 1);
    float xs = hash(vec2(row, tick + 1.0)), xw = 0.1 + 0.5 * hash(vec2(row, tick + 2.0));
    float slice = tear * step(xs, uv.x) * step(uv.x, xs + xw);
    fragColor = vec4(mix(col, vec3(1), block * 0.5), (slice * 0.5 + block * 0.6 + abs(scan)) * uStrength);
}
