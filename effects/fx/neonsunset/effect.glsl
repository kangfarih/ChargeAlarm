// The height of the hills at x, 0 in the valley where the road runs.
float neonsunsetHills(float x) {
    float away = smoothstep(0.1, 0.5, abs(x - 0.5));
    float peak = abs(fract(x * 6.0 + 0.3) - 0.5) * 0.09 + abs(fract(x * 13.0) - 0.5) * 0.05;
    return away * (0.02 + peak);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float tall = iResolution.y / iResolution.x;
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;
    float horizon = 0.6;
    float above = horizon - uv.y;
    vec3 sky = mix(vec3(0.95, 0.2, 0.5), vec3(0.1, 0.02, 0.26), smoothstep(0.0, 0.42, above));
    sky = mix(sky, vec3(0.02, 0.0, 0.09), smoothstep(0.3, 0.6, above));

    // Stars, now and then one that falls.
    vec2 g = uv * vec2(26.0, 26.0 * tall);
    vec2 cell = floor(g);
    float star = step(0.965, hash(cell)) * smoothstep(0.3, 0.0, length(fract(g) - 0.5)) * smoothstep(0.2, 0.45, above);
    star *= 0.55 + 0.45 * sin(iTime * 2.5 + hash(cell + 5.0) * 6.28);
    float shot = fract(iTime * 0.17);
    vec2 from = vec2(0.15 + 0.6 * hash(vec2(floor(iTime * 0.17), 3.0)), 0.06 * tall);
    vec2 at = from + vec2(0.5, 0.32) * shot * 3.0;
    float trail = shot < 0.33 ? exp(-segDist(vec2(uv.x, uv.y * tall), at - vec2(0.12, 0.077), at) * 260.0) : 0.0;

    // The sun, cut by bands that slide down and grow wider.
    vec2 c = vec2(uv.x - 0.5, (uv.y - horizon) * tall + 0.27);
    float d = length(c);
    float low = sat((c.y + 0.1) / 0.42);
    float band = fract(c.y * 13.0 - iTime * 0.35);
    float cut = smoothstep(low * 0.75 - 0.05, low * 0.75 + 0.05, band);
    float sun = smoothstep(0.342, 0.336, d) * mix(1.0, cut, step(0.001, low));
    vec3 sunCol = mix(vec3(1.0, 0.86, 0.25), vec3(1.0, 0.12, 0.55), sat((c.y + 0.32) / 0.6));
    float halo = exp(-max(d - 0.33, 0.0) * 5.0) * 0.55;

    vec3 col = sky + vec3(star + trail) + vec3(1.0, 0.25, 0.5) * halo * 0.6;
    col = mix(col, vec3(0.2, 0.02, 0.32), smoothstep(0.342, 0.336, d) * 0.85);   // seen through the gaps between the bands
    col = mix(col, sunCol, sun);
    float cover = max(sun, max(halo * 0.8, max(star, trail)));

    // Dark hills with a bright outline.
    float h = neonsunsetHills(uv.x);
    float hill = smoothstep(h + 0.002, h - 0.002, above);
    float line = exp(-abs(above - h) * 260.0) * smoothstep(0.0, 0.014, h);
    col = mix(col, vec3(0.05, 0.0, 0.13), hill);
    col += vec3(0.3, 0.9, 1.0) * line;
    cover = max(cover, max(hill * 0.85, line));

    // The ground: a grid that rushes towards you.
    float down = -above;
    if (down > 0.0) {
        float z = 0.16 / (down + 0.012);
        float gx = (uv.x - 0.5) * z * 2.4;
        float gz = z * 1.5 + iTime * 1.6;
        float wide = 0.018 + 0.02 * z;
        float lx = smoothstep(wide, 0.0, abs(fract(gx + 0.5) - 0.5));
        float lz = smoothstep(wide * 1.3, 0.0, abs(fract(gz) - 0.5));
        float far = smoothstep(0.0, 0.07, down);
        float grid = max(lx, lz) * (0.35 + 0.65 * far);
        vec3 ground = mix(vec3(0.5, 0.06, 0.4), vec3(0.04, 0.0, 0.12), smoothstep(0.0, 0.12, down));
        col = ground + mix(vec3(1.0, 0.25, 0.85), vec3(0.25, 0.85, 1.0), sat(down * 2.6)) * grid;
        cover = max(grid, 0.8);
    }
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv) * 0.4, col, 0.75 + 0.25 * uStrength), 1.0); return; }
    fragColor = vec4(col, cover * uStrength);
}
