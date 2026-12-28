uniform float p_size; // @label("Size") @range(0.6, 1.4) @default(1.0)
// The glowing gas around the hole. r is the distance in hole radii, dir the direction, spin the turn so far.
float blackholeGas(float r, vec2 dir, float spin) {
    float a = spin + 2.6 * log(r);                       // arms trail behind, like water around a drain
    vec2 d = vec2(dir.x * cos(a) - dir.y * sin(a), dir.x * sin(a) + dir.y * cos(a));
    float streaks = fbm(vec2(d.x * 1.6 + r * 7.0, d.y * 1.6));
    return smoothstep(0.2, 0.85, streaks);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x - 0.5, (uv.y - 0.5) * tall);
    p = vec2(p.x * 0.966 + p.y * 0.259, p.y * 0.966 - p.x * 0.259);     // lean a little to one side
    p /= 0.29 * p_size;                                                // 1 is now the rim of the hole
    float r = max(length(p), 0.001);
    vec2 dir = p / r;
    float spin = iTime * 0.9;
    float hole = smoothstep(1.02, 0.97, r);

    // Light bent all the way around the hole: a thin bright ring, and a soft halo of gas outside it.
    float ring = exp(-abs(r - 1.04) * 26.0);
    float halo = smoothstep(0.98, 1.1, r) * exp(-(r - 1.0) * 3.4) * (0.35 + 0.9 * blackholeGas(r, dir, spin));

    // The flat disc of gas, seen almost from the side. Its near half passes in front of the hole.
    vec2 q = vec2(p.x, p.y / 0.27);
    float dr = max(length(q), 0.001);
    float disc = smoothstep(1.75, 2.15, dr) * smoothstep(4.2, 2.3, dr) * (0.25 + 1.1 * blackholeGas(dr * 0.6, q / dr, spin));
    disc *= p.y > 0.0 ? 1.0 : 1.0 - hole;

    // The side turning towards you is brighter.
    float side = 1.0 - 0.45 * dir.x;
    float heat = ring * 0.9 + (halo * (1.0 - hole) + disc) * side;
    vec3 fire = mix(vec3(0.95, 0.25, 0.05), vec3(1.0, 0.72, 0.35), sat(heat));
    fire = mix(fire, vec3(1.0, 0.96, 0.88), sat(heat - 0.75));
    float lit = sat(heat * uStrength * 1.25);

    if (uLive > 0.5) {
        // Everything behind is pulled around the hole and sinks into the dark near it.
        vec2 bent = 0.5 + (uv - 0.5) * (1.0 - 0.75 / (r * r + 0.35));
        vec3 back = scr(bent) * smoothstep(0.9, 3.4, r) * 0.6;
        vec2 cell = floor(bent * vec2(40.0, 40.0 * tall));
        float star = step(0.984, hash(cell)) * smoothstep(0.35, 0.0, length(fract(bent * vec2(40.0, 40.0 * tall)) - 0.5));
        back += vec3(star) * smoothstep(1.1, 1.6, r) * (0.6 + 0.4 * sin(iTime * 2.0 + hash(cell + 7.0) * 6.28));
        fragColor = vec4(mix(back * (1.0 - hole), fire, lit), 1.0); return;
    }
    float dark = max(hole * 0.92, 0.55 * smoothstep(2.4, 1.0, r));
    float a = sat(lit + dark * (1.0 - lit));
    fragColor = vec4(fire * lit / max(a, 0.001), a);
}
