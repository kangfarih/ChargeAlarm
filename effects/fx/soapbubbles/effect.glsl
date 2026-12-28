uniform float p_shine; // @label("Rainbow shine") @range(0.3, 1.6) @default(1.0)
vec3 soapbubblesFilm(float v) {
    return 0.55 + 0.45 * cos(6.28318 * (v + vec3(0.0, 0.33, 0.67)));
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    vec3 sky = mix(vec3(0.12, 0.42, 0.85), vec3(0.5, 0.48, 0.95), smoothstep(0.0, 0.7, uv.y));
    sky = mix(sky, vec3(1.0, 0.6, 0.76), smoothstep(0.45, 1.05, uv.y));
    // Soft spots of light, out of focus.
    for (int i = 0; i < 7; i++) {
        float k = float(i);
        vec2 at = vec2(fract(k * 0.618 + 0.1), fract(k * 0.382 + 0.05 + iTime * 0.006) * tall);
        float size = 0.07 + 0.09 * hash(vec2(k, 1.0));
        sky += vec3(1.0, 0.92, 0.85) * 0.07 * smoothstep(size, size * 0.82, length(p - at));
    }
    vec3 col = sky;
    float cover = 0.96;
    vec2 bend = vec2(0.0);
    for (int i = 0; i < 15; i++) {
        float k = float(i);
        float near = fract(k * 0.382 + 0.12);
        float seed = hash(vec2(k, 12.0));
        float size = 0.04 + 0.15 * near * near + 0.03 * seed;
        float path = tall + size * 4.0;
        float way = iTime * (0.06 + 0.09 * near) + fract(k * 0.618) * path;
        float round1 = floor(way / path);
        float gone = mod(way, path);
        // Some burst before they reach the top.
        float end = path * (0.45 + 0.9 * hash(vec2(k, round1 + 20.0)));
        float x = hash(vec2(k, round1)) + 0.05 * sin(iTime * 0.6 + k * 2.0) + 0.012 * sin(iTime * 2.1 + k);
        vec2 l = (p - vec2(x, tall + size * 1.6 - gone)) / size;
        float wob = 0.05 * sin(iTime * 2.6 + k * 1.9);
        l *= vec2(1.0 + wob, 1.0 - wob);
        float r = length(l);
        if (gone < end) {
            if (r < 1.0) {
                float deep = sqrt(1.0 - r * r);
                float rim = pow(1.0 - deep, 1.7);
                float flow = vnoise(l * 1.7 + vec2(iTime * 0.35, k * 3.0 - iTime * 0.2));
                vec3 film = soapbubblesFilm(1.5 * r * r + 1.1 * flow + 0.4 * l.y + 0.05 * iTime + seed);
                float edge1 = smoothstep(1.0, 0.975, r);
                float a = sat(0.12 + 1.15 * rim) * edge1;
                col = mix(col, mix(vec3(0.9, 0.95, 1.0), film, sat(0.8 * p_shine)), a * (0.55 + 0.35 * uStrength));
                col += film * 0.12 * p_shine * (1.0 - rim) * flow * edge1;
                // The window, and its upside-down copy on the far side.
                vec2 w = l - vec2(-0.42, -0.46);
                float shine = smoothstep(0.26, 0.12, length(vec2(w.x + w.y * 0.5, w.y - w.x * 0.6)) + 0.1 * abs(w.x));
                float low = smoothstep(0.13, 0.04, length(l - vec2(0.46, 0.5)));
                col += vec3(1.0) * (shine * 0.75 + low * 0.4) * edge1;
                bend += l * rim * size * 0.8;
                cover = max(cover, a);
            }
        } else if (gone < end + 0.045) {
            // Droplets fly off where it burst.
            float f = (gone - end) / 0.045;
            float part = 14.0;
            float a = atan(l.y, l.x) / 6.28318 * part;
            float d = length(vec2((fract(a) - 0.5) * r * 0.45, r - 1.0 - 0.35 * f));
            col += vec3(1.0) * smoothstep(0.09, 0.03, d) * (1.0 - f);
        }
    }
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv - vec2(bend.x, bend.y / tall)), col, 0.86), 1.0); return; }
    fragColor = vec4(col, cover * (0.92 + 0.08 * uStrength));
}
