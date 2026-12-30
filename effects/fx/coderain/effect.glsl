uniform vec3  p_tint;    // @label("Colour") @color @default(0.1, 0.95, 0.35)
uniform float p_size;    // @label("Size") @range(0.7, 1.5) @default(1.0)
uniform float p_streams; // @label("Streams") @range(0.3, 1.0) @default(0.7)
uniform float p_trail;   // @label("Trail") @range(0.5, 1.6) @default(1.0)
uniform float p_glow;    // @label("Glow") @range(0.0, 1.5) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// An invented alphabet: 24 rune-like glyphs of four strokes each, on a grid 4 wide and 6 high.
const vec4 coderain_strokes[96] = vec4[96](
    vec4(2.0, 0.0, 2.0, 6.0), vec4(2.0, 1.0, 4.0, 3.0), vec4(2.0, 4.0, 0.0, 3.0), vec4(3.0, 5.2, 4.0, 5.2),
    vec4(0.0, 0.0, 0.0, 6.0), vec4(0.0, 1.0, 3.0, 3.0), vec4(3.0, 3.0, 0.0, 5.0), vec4(4.0, 0.0, 4.0, 1.4),
    vec4(4.0, 0.0, 4.0, 6.0), vec4(4.0, 3.0, 0.0, 1.0), vec4(0.0, 1.0, 0.0, 4.0), vec4(1.4, 5.6, 2.4, 5.6),
    vec4(2.0, 0.0, 0.0, 2.0), vec4(2.0, 0.0, 4.0, 2.0), vec4(2.0, 0.0, 2.0, 6.0), vec4(1.0, 4.4, 3.0, 4.4),
    vec4(0.0, 3.0, 2.0, 0.0), vec4(2.0, 0.0, 4.0, 3.0), vec4(4.0, 3.0, 2.0, 6.0), vec4(2.0, 6.0, 0.0, 3.0),
    vec4(0.0, 0.0, 4.0, 2.0), vec4(4.0, 2.0, 0.0, 4.0), vec4(0.0, 4.0, 0.0, 6.0), vec4(4.0, 4.6, 4.0, 6.0),
    vec4(2.0, 0.0, 2.0, 2.4), vec4(2.0, 2.4, 0.0, 4.4), vec4(2.0, 2.4, 4.0, 4.4), vec4(2.0, 5.0, 2.0, 6.0),
    vec4(0.0, 0.0, 0.0, 3.0), vec4(0.0, 3.0, 4.0, 3.0), vec4(4.0, 3.0, 4.0, 6.0), vec4(2.0, 0.0, 3.4, 0.0),
    vec4(1.0, 0.0, 1.0, 6.0), vec4(1.0, 0.0, 4.0, 2.0), vec4(1.0, 3.0, 4.0, 5.0), vec4(3.0, 0.0, 4.0, 0.0),
    vec4(0.0, 6.0, 2.0, 2.0), vec4(2.0, 2.0, 4.0, 6.0), vec4(2.0, 2.0, 2.0, 0.0), vec4(0.0, 0.0, 0.8, 1.0),
    vec4(3.0, 0.0, 3.0, 6.0), vec4(3.0, 0.0, 0.0, 2.0), vec4(0.0, 2.0, 3.0, 4.0), vec4(0.4, 5.6, 1.4, 5.6),
    vec4(0.0, 1.0, 4.0, 1.0), vec4(2.0, 1.0, 2.0, 4.0), vec4(2.0, 4.0, 0.0, 6.0), vec4(2.0, 4.0, 4.0, 6.0),
    vec4(2.0, 0.0, 2.0, 6.0), vec4(0.0, 0.0, 2.0, 2.6), vec4(4.0, 0.0, 2.0, 2.6), vec4(0.2, 5.6, 1.0, 5.6),
    vec4(0.0, 0.0, 0.0, 6.0), vec4(4.0, 0.0, 4.0, 6.0), vec4(0.0, 2.0, 4.0, 4.0), vec4(1.7, 0.0, 2.3, 0.0),
    vec4(4.0, 0.0, 0.0, 2.0), vec4(0.0, 2.0, 4.0, 4.0), vec4(4.0, 4.0, 0.0, 6.0), vec4(0.0, 0.0, 0.6, 0.0),
    vec4(1.0, 0.0, 1.0, 4.0), vec4(1.0, 4.0, 4.0, 4.0), vec4(4.0, 4.0, 4.0, 1.6), vec4(2.6, 6.0, 2.6, 5.4),
    vec4(0.0, 3.0, 4.0, 3.0), vec4(0.0, 3.0, 2.0, 0.0), vec4(4.0, 3.0, 2.0, 6.0), vec4(3.6, 0.0, 4.0, 0.6),
    vec4(2.0, 0.0, 2.0, 6.0), vec4(2.0, 0.0, 4.0, 1.6), vec4(4.0, 1.6, 2.0, 3.2), vec4(0.0, 4.8, 2.0, 3.6),
    vec4(0.0, 0.0, 4.0, 6.0), vec4(4.0, 0.0, 2.6, 2.0), vec4(1.4, 4.0, 0.0, 6.0), vec4(0.0, 3.0, 0.8, 3.0),
    vec4(0.0, 0.0, 0.0, 2.4), vec4(0.0, 2.4, 4.0, 5.0), vec4(4.0, 5.0, 4.0, 6.0), vec4(4.0, 0.0, 4.0, 2.4),
    vec4(2.0, 0.0, 2.0, 3.0), vec4(2.0, 3.0, 0.0, 3.0), vec4(0.0, 3.0, 0.0, 6.0), vec4(4.0, 1.0, 4.0, 5.0),
    vec4(0.0, 1.4, 2.0, 0.0), vec4(2.0, 0.0, 2.0, 6.0), vec4(2.0, 6.0, 4.0, 4.6), vec4(3.6, 1.6, 3.6, 2.6),
    vec4(0.0, 0.0, 4.0, 0.0), vec4(0.0, 0.0, 2.0, 3.0), vec4(4.0, 0.0, 2.0, 3.0), vec4(2.0, 3.0, 2.0, 6.0),
    vec4(0.0, 6.0, 4.0, 6.0), vec4(0.0, 6.0, 2.0, 3.0), vec4(4.0, 6.0, 2.0, 3.0), vec4(2.0, 3.0, 2.0, 0.0)
);

// How far f (0 to 1 across the cell) is from the strokes of a glyph, in cell heights.
float coderain_glyph(vec2 f, float which) {
    vec2 q = vec2(f.x * 6.4 - 1.2, f.y * 8.4 - 1.2);
    int first = int(which) * 4;
    float d = 9.0;
    for (int i = 0; i < 4; i++) {
        vec4 k = coderain_strokes[first + i];
        d = min(d, segDist(q, k.xy, k.zw));
    }
    return d / 8.4;
}

// One sheet of falling glyphs. x: the glyphs, y: the white leading ones, z: glow.
vec3 coderain_sheet(vec2 uv, float tall, float columns, float t, float seed, float share, float trail, float soft, float px) {
    vec2 grid = vec2(columns, columns * tall * 0.74);
    vec2 g = vec2(uv.x + 0.37 * seed / columns, uv.y) * grid;
    vec2 cell = floor(g), f = g - cell;
    vec3 sum = vec3(0.0);
    // Two streams share each column, so that it is not empty for long.
    for (int k = 0; k < 2; k++) {
        vec2 id = vec2(cell.x + seed * 41.0, float(k) * 7.0 + seed);
        if (hash(id + 0.5) > share) continue;
        float speed = 5.0 + 9.0 * sq(hash(id + 1.7));
        float len = (9.0 + 20.0 * hash(id + 2.9)) * trail;
        float loop = grid.y + len + 6.0;
        float run = t * speed + hash(id + 4.1) * loop;
        float head = mod(run, loop), front = floor(head);
        float behind = front - cell.y;
        // A soft light around the leading glyph, inside its column.
        vec2 near = vec2(f.x - 0.5, (g.y - front - 0.5) * 0.8);
        sum.z += 0.55 * exp(-dot(near, near) * 7.0) * smoothstep(0.5, 0.25, abs(near.x));
        if (behind < 0.0 || behind > len) continue;
        float age = behind / len;
        // Most glyphs stay, some keep changing, and the leading one is always new.
        float restless = hash(cell + seed * 3.0);
        float turn = behind < 0.5 ? run : (restless > 0.72 ? floor(t * (2.0 + 6.0 * restless) + restless * 9.0) : 0.0);
        float pick = floor(hash(cell + vec2(floor(run / loop) * 5.0 + floor(turn) * 1.3, seed)) * 23.99);
        float d = coderain_glyph(f, pick);
        float ink = smoothstep(0.052 + soft + px * grid.y, 0.052 - soft, d);
        float halo = exp(-d * 11.0);
        float fade = pow(1.0 - age, 1.5) * (0.65 + 0.35 * hash(cell + 8.0 + floor(t * 7.0)));
        float lead = behind < 0.5 ? 1.0 : (behind < 1.5 ? 0.35 : 0.0);
        sum.x = max(sum.x, ink * max(fade, lead));
        sum.y = max(sum.y, ink * lead);
        sum.z += halo * (0.28 * fade + 0.6 * lead);
    }
    return sum;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x, px = 1.0 / iResolution.y;
    float wide = tall < 1.0 ? 3.2 : 1.0;                                         // more columns on a computer
    float size = wide / p_size;

    // Three sheets: small and dim at the back, large and few in front.
    vec3 col = vec3(0.0);
    float cover = 0.0;
    vec3 white = mix(p_tint, vec3(1.0), 0.8);
    for (int i = 0; i < 3; i++) {
        if (DETAIL < 1 && i == 0) continue;
        float fi = float(i);
        float columns = floor((i == 0 ? 34.0 : (i == 1 ? 20.0 : 11.0)) * size);
        float share = p_streams * (i == 0 ? 0.75 : (i == 1 ? 0.8 : 0.3));
        float power = i == 0 ? 0.26 : (i == 1 ? 0.95 : 0.8);
        float soft = i == 0 ? 0.03 : (i == 1 ? 0.012 : 0.02);
        vec3 g = coderain_sheet(uv, tall, columns, iTime * (0.75 + 0.25 * fi), fi + 1.0, share, p_trail, soft, px);
        float light = sat(g.x * power);
        // A nearer glyph hides the ones behind it.
        col = mix(col, p_tint * (0.25 + 0.75 * g.x), light);
        col += (white - p_tint * 0.4) * g.y * power;
        col += p_tint * g.z * p_glow * power * 0.5;
        cover = max(cover, max(light, sat(g.z * p_glow * power * 0.6)));
    }
    col = sat(col * (0.55 + 0.45 * uStrength) * 1.1);
    if (uLive > 0.5) {
        float dim = dot(scr(uv), vec3(0.3, 0.6, 0.1));
        vec3 back = p_tint * (0.012 + 0.10 * dim + 0.025 * fbm(uv * vec2(2.0, 3.0) + vec2(0.0, -iTime * 0.1)));
        fragColor = vec4(sat(back * (1.0 - cover) + col), 1.0);
        return;
    }
    float a = sat(max(max(col.r, col.g), col.b));
    fragColor = vec4(col / max(a, 0.001), max(a, 0.0));
}
