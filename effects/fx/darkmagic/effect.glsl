// ---- Dark magic: green flames, a turning rune sigil, rising embers. ----

// Elder Futhark runes (a public-domain historical alphabet) as straight strokes,
// in a 0.6 x 1 glyph box with y pointing outward from the circle.
// Order: f u th a r k g w h n i j ei p z s t b e m l ng d o.
const vec4 RUNE_STROKES[77] = vec4[77](
    vec4(0.1,0,0.1,1), vec4(0.1,0.55,0.5,0.85), vec4(0.1,0.8,0.45,1), vec4(0.1,0,0.1,1), vec4(0.1,1,0.5,0.7),
    vec4(0.5,0.7,0.5,0), vec4(0.1,0,0.1,1), vec4(0.1,0.75,0.45,0.5), vec4(0.45,0.5,0.1,0.25), vec4(0.1,0,0.1,1),
    vec4(0.1,1,0.45,0.75), vec4(0.1,0.75,0.45,0.5), vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.8), vec4(0.45,0.8,0.1,0.55),
    vec4(0.1,0.55,0.45,0), vec4(0.45,1,0.1,0.75), vec4(0.1,0.75,0.45,0.5), vec4(0.05,1,0.55,0), vec4(0.55,1,0.05,0),
    vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.8), vec4(0.45,0.8,0.1,0.6), vec4(0.1,0,0.1,1), vec4(0.5,0,0.5,1),
    vec4(0.1,0.7,0.5,0.4), vec4(0.3,0,0.3,1), vec4(0.1,0.65,0.5,0.4), vec4(0.3,0,0.3,1), vec4(0.25,1,0.05,0.75),
    vec4(0.05,0.75,0.25,0.5), vec4(0.35,0.5,0.55,0.25), vec4(0.55,0.25,0.35,0), vec4(0.3,0,0.3,1), vec4(0.3,1,0.5,0.85),
    vec4(0.3,0,0.1,0.15), vec4(0.1,0,0.1,1), vec4(0.1,1,0.4,0.75), vec4(0.4,0.75,0.5,0.95), vec4(0.1,0,0.4,0.25),
    vec4(0.4,0.25,0.5,0.05), vec4(0.3,0,0.3,1), vec4(0.3,0.6,0.05,0.95), vec4(0.3,0.6,0.55,0.95), vec4(0.45,1,0.1,0.7),
    vec4(0.1,0.7,0.45,0.35), vec4(0.45,0.35,0.1,0), vec4(0.3,0,0.3,1), vec4(0.3,1,0.05,0.7), vec4(0.3,1,0.55,0.7),
    vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.75), vec4(0.45,0.75,0.1,0.5), vec4(0.1,0.5,0.45,0.25), vec4(0.45,0.25,0.1,0),
    vec4(0.1,0,0.1,1), vec4(0.5,0,0.5,1), vec4(0.1,1,0.3,0.7), vec4(0.3,0.7,0.5,1), vec4(0.1,0,0.1,1),
    vec4(0.5,0,0.5,1), vec4(0.1,1,0.5,0.6), vec4(0.5,1,0.1,0.6), vec4(0.1,0,0.1,1), vec4(0.1,1,0.45,0.75),
    vec4(0.3,0.85,0.55,0.5), vec4(0.55,0.5,0.3,0.15), vec4(0.3,0.15,0.05,0.5), vec4(0.05,0.5,0.3,0.85), vec4(0.05,0,0.05,1),
    vec4(0.55,0,0.55,1), vec4(0.05,1,0.55,0), vec4(0.55,1,0.05,0), vec4(0.3,1,0.55,0.72), vec4(0.3,1,0.05,0.72),
    vec4(0.55,0.72,0,0), vec4(0.05,0.72,0.6,0));
const int RUNE_START[25] = int[25](0,3,6,9,12,16,18,20,23,26,28,29,33,36,41,44,47,50,55,59,63,65,69,73,77);
// The ring spells "CHARGE . ME . PLUG . IN ." (-1 is a word divider).
const int RUNE_PHRASE[18] = int[18](5,8,3,4,6,18,-1,19,18,-1,13,20,1,6,-1,10,9,-1);

float runeDist(int rune, vec2 g) {
    if (rune < 0) return min(length(g - vec2(0.3, 0.35)), length(g - vec2(0.3, 0.65))) - 0.04;
    float d = 1e3;
    // No rune has more than 5 strokes. The Studio only takes loops with a fixed number of rounds.
    for (int k = 0; k < 5; k++) {
        int i = RUNE_START[rune] + k;
        if (i >= RUNE_START[rune + 1]) break;
        d = min(d, segDist(g, RUNE_STROKES[i].xy, RUNE_STROKES[i].zw));
    }
    return d;
}

// Distance to the outline of a square with corners on a circle of radius `rad`.
float squareDist(vec2 p, float rot, float rad) {
    float cs = cos(rot), sn = sin(rot);
    vec2 q = abs(vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs));
    float h = rad * 0.7071;
    return abs(max(q.x, q.y) - h) + max(0.0, min(q.x, q.y) - h);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y, p = uv * asp;
    float t = iTime;
    float grow = smoothstep(0.0, 3.0, t);
    float e = edge(uv);
    float fit = min(asp.x, 1.0);          // keeps the circle inside a tall phone screen

    // Green fire rising from the edges (y = 1 is the bottom of the screen).
    vec2 fp = p * vec2(3.0, 2.2) / sqrt(fit);
    vec2 w = vec2(fbm(fp + vec2(0, t * 0.9)), fbm(fp + vec2(3.1, t * 1.2)));
    float flame = fbm(fp * 1.4 + w * 2.0 + vec2(0, t * 1.7));
    float reach = e + (flame - 0.5) * 0.95 + uv.y * 0.18;
    float fire = smoothstep(0.74 + 0.3 * (1.0 - grow), 1.12, reach);
    float lick = fbm(fp * 4.0 + w * 3.0 + vec2(0, t * 2.6));
    fire = sat(fire * (0.6 + 0.8 * lick));
    vec3 fcol = mix(vec3(0.0, 0.08, 0.02), vec3(0.08, 0.75, 0.18), smoothstep(0.1, 0.6, fire));
    fcol = mix(fcol, vec3(0.55, 1.0, 0.45), smoothstep(0.8, 1.0, fire));
    float fireA = smoothstep(0.0, 0.45, fire) * 0.92;

    // Rune band between two circles, turning slowly.
    vec2 c = (uv - 0.5) * asp / fit;
    float r = length(c), ang = atan(c.y, c.x);
    float R0 = 0.33, R1 = 0.40;
    float ring = exp(-sq((r - R0) / 0.0028)) + exp(-sq((r - R1) / 0.0028)) + 0.6 * exp(-sq((r - 0.44) / 0.0022));
    float a1 = ang + t * 0.18;
    float segs = 36.0;
    float pos = (a1 / 6.2831853 + 0.5) * segs;
    float n = floor(pos), lx = fract(pos), ly = (r - R0) / (R1 - R0);
    float rune = 0.0;
    if (ly > 0.0 && ly < 1.0) {
        float arcLen = 6.2831853 * r / segs, gh = (R1 - R0) * 0.72;
        vec2 g = vec2((lx - 0.5) * arcLen / gh + 0.3, (ly - 0.14) / 0.72);
        int idx = int(mod(n, 18.0));
        float d = runeDist(RUNE_PHRASE[idx], g);
        rune = (1.0 - smoothstep(0.045, 0.095, d)) + 0.35 * exp(-d * d * 80.0);
        float chant = pow(max(0.0, 0.5 + 0.5 * cos(6.2831853 * (n / 18.0 - t * 0.35))), 6.0);
        rune *= 0.65 + 0.9 * chant;
    }
    // Square-based sigil: two crossed squares, an inner circle and a small square.
    float sq1 = squareDist(c, -t * 0.12, R0);
    float sq2 = squareDist(c, -t * 0.12 + 0.7853982, R0);
    float sq3 = squareDist(c, t * 0.3, R0 * 0.38);
    float sq4 = squareDist(c, t * 0.3 + 0.7853982, R0 * 0.38);
    float inner = abs(r - R0 * 0.7071);
    float core = abs(r - R0 * 0.2);
    float lines = 1.5 * exp(-sq(min(sq1, sq2) / 0.0035)) + 1.2 * exp(-sq(min(sq3, sq4) / 0.003))
                + 0.7 * exp(-sq(inner / 0.0022)) + 0.6 * exp(-sq(core / 0.002));
    float sweep = fract(ang / 6.2831853 + 0.25);
    float drawn = smoothstep(sweep - 0.02, sweep, t / 2.0);
    float circle = (ring + rune * 0.9 + lines) * drawn;
    float pulse = 0.7 + 0.3 * sin(t * 3.0);
    float glow = exp(-sq((r - 0.365) / 0.08)) * 0.12 * smoothstep(0.5, 3.0, t);
    circle *= pulse;
    // Pulse waves rippling out from the sigil.
    for (int k = 0; k < 2; k++) {
        float ph = fract(t / 2.2 + float(k) * 0.5);
        float rw = R1 + ph * 0.7;
        circle += exp(-sq((r - rw) / (0.004 + 0.02 * ph))) * (1.0 - ph) * 0.5 * smoothstep(1.0, 2.5, t);
    }
    // Sparks spiralling into the sigil.
    float spiral = 0.0;
    for (int k = 0; k < 28; k++) {
        float h = hash(vec2(k, 41));
        float life = fract(t * (0.18 + 0.1 * h) + h);
        float rad = mix(0.95, R1, life);
        float an = h * 6.2831853 + life * 3.5;
        vec2 sp = vec2(cos(an), sin(an)) * rad;
        float d2 = dot(c - sp, c - sp);
        spiral += exp(-d2 * 9000.0) * sin(life * 3.14159) * 1.4 + exp(-d2 * 900.0) * sin(life * 3.14159) * 0.15;
    }
    circle += spiral * smoothstep(0.5, 2.0, t);

    // Embers drifting up.
    float motes = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 8.0 + float(l) * 6.0;
        vec2 g = p * sc + vec2(sin(p.y * 6.0 + t) * 0.3, t * (0.5 + float(l) * 0.25) * sc * 0.1);
        vec2 cc = floor(g), f = fract(g) - 0.5;
        vec2 o = (hash2(cc) - 0.5) * 0.6;
        float alive = step(0.8, hash(cc + 5.3));
        float tw = 0.5 + 0.5 * sin(t * 4.0 + hash(cc) * 6.28);
        motes += alive * tw * exp(-dot(f - o, f - o) * 160.0);
    }
    motes *= smoothstep(0.25, 0.85, e) * grow;

    // Dark orbs, like doom magic: few of them, each born big, drifting up while it
    // shrinks and fades away, like the green fire's embers.
    float tar = 0.0, rim = 0.0, shine = 0.0;
    for (int l = 0; l < 2; l++) {
        float sc = 2.4 + float(l) * 1.8;
        vec2 g = p * sc / fit;
        vec2 cc = floor(g), f = fract(g) - 0.5;
        float h = hash(cc + 9.1 + float(l) * 5.0);
        float alive = step(0.78, h);
        float life = fract(t * (0.12 + 0.08 * hash(cc + 2.2)) + hash(cc + 4.4));
        float shrink = 1.0 - life;
        float rad = (0.06 + 0.2 * hash(cc + 3.7)) * (0.15 + 0.85 * shrink);
        vec2 o = (hash2(cc + float(l) * 7.0) - 0.5) * 0.3 + vec2(sin(life * 6.0 + h * 6.28) * 0.06, -life * 0.35 + 0.15);
        vec2 q = f - o;
        float d = length(q);
        float fade = smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.55, life);
        float body = smoothstep(rad, rad * 0.7, d) * 0.85 * fade;
        tar = max(tar, alive * body);
        rim += alive * exp(-sq((d - rad) / 0.012)) * 0.7 * fade;
        vec2 hl = q - vec2(-rad * 0.35, -rad * 0.4);
        shine += alive * exp(-dot(hl, hl) / (rad * rad * 0.05 + 1e-4)) * 0.35 * fade;
    }
    tar = sat(tar) * smoothstep(0.5, 2.5, t);
    rim = sat(rim) * smoothstep(0.5, 2.5, t);
    shine = sat(shine) * smoothstep(0.5, 2.5, t);

    vec3 green = vec3(0.35, 1.0, 0.45);
    vec3 magic = green * (circle + glow) + vec3(0.5, 1.0, 0.5) * motes;
    if (uLive > 0.5) {
        float sw = 0.06 * grow * exp(-r * 3.0) * sin(t * 0.7);
        float cs = cos(sw), sn = sin(sw);
        vec2 rc = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
        vec3 base = scr(rc * fit / asp + 0.5);
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        vec3 cursed = lum * vec3(0.35, 0.85, 0.45) * (1.0 - 0.55 * smoothstep(0.4, 1.1, e));
        base = mix(base, cursed, 0.8 * grow);
        fragColor = vec4(sat(mix(mix(base, fcol, fireA), vec3(0.0, 0.025, 0.01), tar * 0.8) + magic), max(grow, max(fireA, tar * 0.88))); return;
    }
    float shade = smoothstep(0.3, 1.1, e) * 0.55 * grow;
    float a = max(fireA, shade);
    vec3 col = mix(vec3(0.0, 0.05, 0.01), fcol, fireA / max(a, 1e-3));
    float add = sat(circle + glow + motes);
    vec3 lit = mix(col, green * 1.1, add / max(a + add, 1e-3));
    float cover = a + add;
    // Tar sits under the glowing lines: darken what is behind, then keep the lines on top.
    lit = mix(lit, vec3(0.0, 0.025, 0.01), tar * 0.8 * (1.0 - sat(add)));
    cover = max(cover, tar * 0.75);
    fragColor = vec4(lit, cover);
}
