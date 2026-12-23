import AppKit
import MetalKit

/// GPU-drawn effects that use real (CC0) textures. Compiled when the app runs,
/// so no Xcode shader tools are needed and macOS 13 keeps working.
///
/// When Screen Recording is allowed, each shader also gets a live picture of the
/// screen (texture 2) and can blur, bend or tear it. Without it, they paint on top.
enum ShaderEffects {
    static let supported: Set<ScreenEffect> = [.danger, .radiation, .frozen, .damaged, .oldTV, .overload, .water, .lightsOut, .glitch, .darkMagic, .chaosMagic, .sorcererMagic]

    static let source = """
    #include <metal_stdlib>
    using namespace metal;

    struct U { float2 size; float time; float strength; float fade; float kind; float percent; float live; float2 cursor; };
    struct V { float4 pos [[position]]; float2 uv; };

    vertex V vmain(uint id [[vertex_id]]) {
        float2 p = float2((id << 1) & 2, id & 2);
        V v; v.pos = float4(p * 2 - 1, 0, 1); v.uv = float2(p.x, 1 - p.y); return v;
    }

    constexpr sampler rep(address::repeat, filter::linear);
    constexpr sampler clampS(address::clamp_to_edge, filter::linear);

    float hash(float2 p) { return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }
    float2 hash2(float2 p) { return fract(sin(float2(dot(p, float2(127.1, 311.7)), dot(p, float2(269.5, 183.3)))) * 43758.5453); }
    float vnoise(float2 p) {
        float2 i = floor(p), f = fract(p); f = f * f * (3 - 2 * f);
        return mix(mix(hash(i), hash(i + float2(1,0)), f.x), mix(hash(i + float2(0,1)), hash(i + float2(1,1)), f.x), f.y);
    }
    float fbm(float2 p) { float s = 0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
    // Distance to nearest and second-nearest cell point.
    float2 voronoi(float2 p) {
        float2 n = floor(p), f = fract(p); float a = 8, b = 8;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            float2 g = float2(i, j), r = g + hash2(n + g) - f; float d = dot(r, r);
            if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
        }
        return float2(sqrt(a), sqrt(b));
    }

    // 0 in the middle of the screen, 1 at the edges (screen-shaped oval).
    float edge(float2 uv) { float2 d = (uv - 0.5) * 2; return length(d * float2(1.0, 0.9)) / 1.27; }

    // Painted-on result (premultiplied alpha).
    float4 out(float3 c, float a, constant U& u) { a = saturate(a) * u.fade; return float4(c * a, a); }

    float3 scr(texture2d<float> s, float2 uv) { return s.sample(clampS, uv).rgb; }
    float3 blurScr(texture2d<float> s, float2 uv, float r, float2 size) {
        float3 c = 0;
        for (int i = 0; i < 12; i++) {
            float a = i * 2.39996, d = sqrt((i + 0.5) / 12.0) * r;
            c += s.sample(clampS, uv + float2(cos(a), sin(a)) * d / size).rgb;
        }
        return c / 12.0;
    }
    // Shows a changed copy of the screen where `cover` > 0, transparent elsewhere.
    float4 outLive(float3 c, float cover, constant U& u) { float a = saturate(cover) * u.fade; return float4(c * a, a); }

    fragment float4 danger(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv;
        float beat = pow(0.5 - 0.5 * cos(u.time * 5.0), 2.0);
        float n = fbm(uv * 4 + float2(0, u.time * 0.4));
        float e = edge(uv) + (n - 0.5) * 0.25;
        float glow = smoothstep(0.55 - 0.15 * beat, 1.05, e);
        float3 col = mix(float3(0.5, 0, 0), float3(1, 0.15, 0.05), glow);
        float ang = atan2(uv.y - 0.5, uv.x - 0.5);
        float sweep = pow(0.5 + 0.5 * cos(ang - u.time * 3.0), 8.0);
        float a = (glow * (0.45 + 0.45 * beat) + sweep * smoothstep(0.75, 1.1, e) * 0.5) * u.strength * 1.35;
        a *= 0.9 + 0.1 * sin(uv.y * u.size.y * 1.5);
        if (u.live > 0.5) {
            // Red-shifted, slightly split picture at the edges.
            float k = glow * 0.006 * (0.5 + beat);
            float2 d = (uv - 0.5) * k;
            float3 base = float3(scr(s, uv + d).r, scr(s, uv).g, scr(s, uv - d).b);
            return outLive(mix(base, col + sweep * 0.3, saturate(a)), max(glow, saturate(a)), u);
        }
        return out(col + sweep * 0.3, a, u);
    }

    fragment float4 radiation(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, asp = u.size / u.size.y, p = uv * asp;
        float t = u.time;
        // Two layers of domain-warped toxic gas rolling in from the edges.
        float2 q = float2(fbm(p * 1.6 + t * 0.06), fbm(p * 1.6 + float2(5.2, 1.3) - t * 0.05));
        float2 r = float2(fbm(p * 1.6 + 4.0 * q + float2(1.7, 9.2) + t * 0.12), fbm(p * 1.6 + 4.0 * q + float2(8.3, 2.8) - t * 0.1));
        float gas = fbm(p * 1.6 + 4.0 * r);
        float e = edge(uv);
        float mask = smoothstep(0.35, 1.0, e + (gas - 0.5) * 0.7);
        float3 col = mix(float3(0.08, 0.3, 0.02), float3(0.55, 1.0, 0.15), smoothstep(0.3, 0.85, gas));
        col = mix(col, float3(0.85, 1.0, 0.3), pow(gas, 4.0));
        // Soft glowing motes drifting upward.
        float motes = 0;
        for (int l = 0; l < 2; l++) {
            float sc = 9.0 + l * 7.0;
            float2 g = p * sc + float2(0, t * (0.35 + l * 0.2) * sc * 0.1);
            float2 c = floor(g), f = fract(g) - 0.5;
            float2 o = (hash2(c) - 0.5) * 0.6;
            float alive = step(0.82, hash(c + 3.1));
            float tw = 0.5 + 0.5 * sin(t * 3.0 + hash(c) * 6.28);
            motes += alive * tw * exp(-dot(f - o, f - o) * 140.0);
        }
        motes *= smoothstep(0.3, 0.9, e);
        float pulse = 0.8 + 0.2 * sin(t * 2.0);
        float a = mask * 0.85 * pulse * u.strength;
        if (u.live > 0.5) {
            // Heat-haze wobble and sickly tint of the real screen.
            float2 w = (float2(fbm(p * 5 + t), fbm(p * 5 - t)) - 0.5) * 0.012 * mask;
            float3 base = scr(s, uv + w);
            base = mix(base, base * float3(0.7, 1.15, 0.6), mask);
            return outLive(mix(base, col, a * 0.8) + float3(0.6, 1, 0.3) * motes, max(mask, motes), u);
        }
        return out(col + float3(0.6, 1, 0.3) * motes, a + motes, u);
    }

    // Dark magic: green sorcery. Green flames lick in from the edges, a rune
    // sigil (circles and crossed squares) turns in the middle, embers rise, and the screen drains to dark green
    // with a slow swirl toward the centre.
    float segDist(float2 p, float2 a, float2 b) {
        float2 pa = p - a, ba = b - a;
        return length(pa - ba * saturate(dot(pa, ba) / dot(ba, ba)));
    }

    // Elder Futhark runes (a public-domain historical alphabet) as straight strokes,
    // in a 0.6 x 1 glyph box with y pointing outward from the circle.
    // Order: f u th a r k g w h n i j ei p z s t b e m l ng d o.
    constant float4 RUNE_STROKES[77] = {
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 0.55, 0.5, 0.85),
        float4(0.1, 0.8, 0.45, 1),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.5, 0.7),
        float4(0.5, 0.7, 0.5, 0),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 0.75, 0.45, 0.5),
        float4(0.45, 0.5, 0.1, 0.25),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.45, 0.75),
        float4(0.1, 0.75, 0.45, 0.5),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.45, 0.8),
        float4(0.45, 0.8, 0.1, 0.55),
        float4(0.1, 0.55, 0.45, 0),
        float4(0.45, 1, 0.1, 0.75),
        float4(0.1, 0.75, 0.45, 0.5),
        float4(0.05, 1, 0.55, 0),
        float4(0.55, 1, 0.05, 0),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.45, 0.8),
        float4(0.45, 0.8, 0.1, 0.6),
        float4(0.1, 0, 0.1, 1),
        float4(0.5, 0, 0.5, 1),
        float4(0.1, 0.7, 0.5, 0.4),
        float4(0.3, 0, 0.3, 1),
        float4(0.1, 0.65, 0.5, 0.4),
        float4(0.3, 0, 0.3, 1),
        float4(0.25, 1, 0.05, 0.75),
        float4(0.05, 0.75, 0.25, 0.5),
        float4(0.35, 0.5, 0.55, 0.25),
        float4(0.55, 0.25, 0.35, 0),
        float4(0.3, 0, 0.3, 1),
        float4(0.3, 1, 0.5, 0.85),
        float4(0.3, 0, 0.1, 0.15),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.4, 0.75),
        float4(0.4, 0.75, 0.5, 0.95),
        float4(0.1, 0, 0.4, 0.25),
        float4(0.4, 0.25, 0.5, 0.05),
        float4(0.3, 0, 0.3, 1),
        float4(0.3, 0.6, 0.05, 0.95),
        float4(0.3, 0.6, 0.55, 0.95),
        float4(0.45, 1, 0.1, 0.7),
        float4(0.1, 0.7, 0.45, 0.35),
        float4(0.45, 0.35, 0.1, 0),
        float4(0.3, 0, 0.3, 1),
        float4(0.3, 1, 0.05, 0.7),
        float4(0.3, 1, 0.55, 0.7),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.45, 0.75),
        float4(0.45, 0.75, 0.1, 0.5),
        float4(0.1, 0.5, 0.45, 0.25),
        float4(0.45, 0.25, 0.1, 0),
        float4(0.1, 0, 0.1, 1),
        float4(0.5, 0, 0.5, 1),
        float4(0.1, 1, 0.3, 0.7),
        float4(0.3, 0.7, 0.5, 1),
        float4(0.1, 0, 0.1, 1),
        float4(0.5, 0, 0.5, 1),
        float4(0.1, 1, 0.5, 0.6),
        float4(0.5, 1, 0.1, 0.6),
        float4(0.1, 0, 0.1, 1),
        float4(0.1, 1, 0.45, 0.75),
        float4(0.3, 0.85, 0.55, 0.5),
        float4(0.55, 0.5, 0.3, 0.15),
        float4(0.3, 0.15, 0.05, 0.5),
        float4(0.05, 0.5, 0.3, 0.85),
        float4(0.05, 0, 0.05, 1),
        float4(0.55, 0, 0.55, 1),
        float4(0.05, 1, 0.55, 0),
        float4(0.55, 1, 0.05, 0),
        float4(0.3, 1, 0.55, 0.72),
        float4(0.3, 1, 0.05, 0.72),
        float4(0.55, 0.72, 0, 0),
        float4(0.05, 0.72, 0.6, 0)
    };
    constant int RUNE_START[25] = {0, 3, 6, 9, 12, 16, 18, 20, 23, 26, 28, 29, 33, 36, 41, 44, 47, 50, 55, 59, 63, 65, 69, 73, 77};
    // The ring spells "CHARGE · ME · PLUG · IN ·" (-1 is a word divider).
    constant int RUNE_PHRASE[18] = {5, 8, 3, 4, 6, 18, -1, 19, 18, -1, 13, 20, 1, 6, -1, 10, 9, -1};

    float runeDist(int rune, float2 g) {
        if (rune < 0) return min(length(g - float2(0.3, 0.35)), length(g - float2(0.3, 0.65))) - 0.04;
        float d = 1e3;
        for (int i = RUNE_START[rune]; i < RUNE_START[rune + 1]; i++)
            d = min(d, segDist(g, RUNE_STROKES[i].xy, RUNE_STROKES[i].zw));
        return d;
    }

    // Distance to the outline of a square with corners on a circle of radius `rad`.
    float squareDist(float2 p, float rot, float rad) {
        float cs = cos(rot), sn = sin(rot);
        float2 q = abs(float2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs));
        float h = rad * 0.7071;
        return abs(max(q.x, q.y) - h) + max(0.0, min(q.x, q.y) - h);
    }

    fragment float4 darkmagic(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, asp = u.size / u.size.y, p = uv * asp;
        float t = u.time;
        float grow = smoothstep(0.0, 3.0, t);
        float e = edge(uv);

        // Green fire rising from the edges (y = 1 is the bottom of the screen).
        float2 fp = p * float2(3.0, 2.2);
        float2 w = float2(fbm(fp + float2(0, t * 0.9)), fbm(fp + float2(3.1, t * 1.2)));
        float flame = fbm(fp * 1.4 + w * 2.0 + float2(0, t * 1.7));
        float reach = e + (flame - 0.5) * 0.95 + uv.y * 0.18;
        float fire = smoothstep(0.74 + 0.3 * (1.0 - grow), 1.12, reach);
        float lick = fbm(fp * 4.0 + w * 3.0 + float2(0, t * 2.6));        // fine flickering tongues
        fire = saturate(fire * (0.6 + 0.8 * lick));
        float3 fcol = mix(float3(0.0, 0.08, 0.02), float3(0.08, 0.75, 0.18), smoothstep(0.1, 0.6, fire));
        fcol = mix(fcol, float3(0.55, 1.0, 0.45), smoothstep(0.8, 1.0, fire));
        float fireA = smoothstep(0.0, 0.45, fire) * 0.92;

        // Rune band between two circles, turning slowly.
        float2 c = (uv - 0.5) * asp;
        float r = length(c), ang = atan2(c.y, c.x);
        float R0 = 0.33, R1 = 0.40;
        float ring = exp(-pow((r - R0) / 0.0025, 2.0)) + exp(-pow((r - R1) / 0.0025, 2.0))
                   + 0.6 * exp(-pow((r - 0.44) / 0.0018, 2.0));
        // Real runes around the band, spelling the phrase twice round the circle,
        // with a glow running through them as if the spell is being chanted.
        float a1 = ang + t * 0.18;
        float segs = 36.0;
        float pos = (a1 / 6.2831853 + 0.5) * segs;
        float n = floor(pos), lx = fract(pos), ly = (r - R0) / (R1 - R0);
        float rune = 0.0;
        if (ly > 0.0 && ly < 1.0) {
            float arc = 6.2831853 * r / segs, gh = (R1 - R0) * 0.72;
            float2 g = float2((lx - 0.5) * arc / gh + 0.3, (ly - 0.14) / 0.72);
            int idx = int(fmod(n, 18.0));
            float d = runeDist(RUNE_PHRASE[idx], g);
            rune = smoothstep(0.075, 0.035, d) + 0.35 * exp(-d * d * 80.0);
            float chant = pow(0.5 + 0.5 * cos(6.2831853 * (n / 18.0 - t * 0.35)), 6.0);
            rune *= 0.65 + 0.9 * chant;
        }
        // Square-based sigil: two crossed squares (an eight-point star), an inner
        // circle and a small square in the middle, each layer turning its own way.
        float sq1 = squareDist(c, -t * 0.12, R0);
        float sq2 = squareDist(c, -t * 0.12 + 0.7853982, R0);
        float sq3 = squareDist(c, t * 0.3, R0 * 0.38);
        float sq4 = squareDist(c, t * 0.3 + 0.7853982, R0 * 0.38);
        float inner = abs(r - R0 * 0.7071);
        float core = abs(r - R0 * 0.2);
        float lines = 1.5 * exp(-pow(min(sq1, sq2) / 0.003, 2.0))
                    + 1.2 * exp(-pow(min(sq3, sq4) / 0.0025, 2.0))
                    + 0.7 * exp(-pow(inner / 0.0018, 2.0))
                    + 0.6 * exp(-pow(core / 0.0016, 2.0));
        // The sigil draws itself in, sweeping round once over the first two seconds.
        float sweep = fract(ang / 6.2831853 + 0.25);
        float drawn = smoothstep(sweep - 0.02, sweep, t / 2.0);
        float circle = (ring + rune * 0.9 + lines) * drawn;
        float pulse = 0.7 + 0.3 * sin(t * 3.0);
        float glow = exp(-pow((r - 0.365) / 0.08, 2.0)) * 0.12 * smoothstep(0.5, 3.0, t);
        circle *= pulse;
        // Pulse waves rippling out from the sigil.
        for (int k = 0; k < 2; k++) {
            float ph = fract(t / 2.2 + k * 0.5);
            float rw = R1 + ph * 0.7;
            circle += exp(-pow((r - rw) / (0.004 + 0.02 * ph), 2.0)) * (1.0 - ph) * 0.5 * smoothstep(1.0, 2.5, t);
        }
        // Sparks spiralling into the sigil.
        float spiral = 0;
        for (int k = 0; k < 28; k++) {
            float h = hash(float2(k, 41));
            float life = fract(t * (0.18 + 0.1 * h) + h);
            float rad = mix(0.95, R1, life);
            float an = h * 6.2831853 + life * 3.5;
            float2 sp = float2(cos(an), sin(an)) * rad;
            float d2 = dot(c - sp, c - sp);
            spiral += exp(-d2 * 9000.0) * sin(life * 3.14159) * 1.4 + exp(-d2 * 900.0) * sin(life * 3.14159) * 0.15;
        }
        circle += spiral * smoothstep(0.5, 2.0, t);

        // Embers drifting up.
        float motes = 0;
        for (int l = 0; l < 2; l++) {
            float sc = 8.0 + l * 6.0;
            float2 g = p * sc + float2(sin(p.y * 6.0 + t) * 0.3, t * (0.5 + l * 0.25) * sc * 0.1);
            float2 cc = floor(g), f = fract(g) - 0.5;
            float2 o = (hash2(cc) - 0.5) * 0.6;
            float alive = step(0.8, hash(cc + 5.3));
            float tw = 0.5 + 0.5 * sin(t * 4.0 + hash(cc) * 6.28);
            motes += alive * tw * exp(-dot(f - o, f - o) * 160.0);
        }
        motes *= smoothstep(0.25, 0.85, e) * grow;

        // Dark orbs, like doom magic: few of them, each born big, drifting up while it
        // shrinks and fades away, like the green fire's embers. (Same as effects.glsl.)
        float tar = 0;
        for (int l = 0; l < 2; l++) {
            float sc = 2.4 + l * 1.8;
            float2 g = p * sc;
            float2 cc = floor(g), f = fract(g) - 0.5;
            float h = hash(cc + 9.1 + l * 5.0);
            float alive = step(0.78, h);
            float life = fract(t * (0.12 + 0.08 * hash(cc + 2.2)) + hash(cc + 4.4));
            float shrink = 1.0 - life;
            float rad = (0.06 + 0.2 * hash(cc + 3.7)) * (0.15 + 0.85 * shrink);
            float2 o = (hash2(cc + l * 7.0) - 0.5) * 0.3 + float2(sin(life * 6.0 + h * 6.28) * 0.06, -life * 0.35 + 0.15);
            float d = length(f - o);
            float fade = smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.55, life);
            tar = max(tar, alive * smoothstep(rad, rad * 0.7, d) * 0.85 * fade);
        }
        tar = saturate(tar) * smoothstep(0.5, 2.5, t);

        float3 green = float3(0.35, 1.0, 0.45);
        float3 magic = green * (circle + glow) + float3(0.5, 1.0, 0.5) * motes;
        if (u.live > 0.5) {
            // Pull the picture into a slow swirl toward the circle and drain it to dark green.
            float sw = 0.06 * grow * exp(-r * 3.0) * sin(t * 0.7);
            float cs = cos(sw), sn = sin(sw);
            float2 rc = float2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
            float3 base = scr(s, rc / asp + 0.5);
            float lum = dot(base, float3(0.3, 0.59, 0.11));
            float3 cursed = lum * float3(0.35, 0.85, 0.45) * (1.0 - 0.55 * smoothstep(0.4, 1.1, e));
            base = mix(base, cursed, 0.8 * grow);
            float3 col = mix(mix(base, fcol, fireA), float3(0.0, 0.025, 0.01), tar * 0.8) + magic;
            return outLive(saturate(col), max(grow, max(fireA, tar * 0.88)), u);
        }
        float shade = smoothstep(0.3, 1.1, e) * 0.55 * grow;
        float a = max(fireA, shade);
        float3 col = mix(float3(0.0, 0.05, 0.01), fcol, fireA / max(a, 1e-3));
        float add = saturate(circle + glow + motes);
        float3 lit = mix(col, green * 1.1, add / max(a + add, 1e-3));
        // Orbs sit under the glowing lines: darken what is behind, keep the lines on top.
        lit = mix(lit, float3(0.0, 0.025, 0.01), tar * 0.8 * (1.0 - saturate(add)));
        return out(lit, max(a + add, tar * 0.75), u);
    }

    // ---- Chaos magic: crimson energy that coils in from the edges, turning hex sigils, red sparks. ----

    float sq(float x) { return x * x; }
    float2 rot2(float2 p, float a) { float c = cos(a), s = sin(a); return float2(p.x * c - p.y * s, p.x * s + p.y * c); }

    // Distance to the outline of a regular hexagon (flat sides) with inner radius r.
    float hexLine(float2 p, float r) {
        p = abs(p);
        float d = max(dot(p, float2(0.8660254, 0.5)), p.y);
        return abs(d - r);
    }

    fragment float4 chaosmagic(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, asp = u.size / u.size.y;
        float t = u.time;
        float grow = smoothstep(0.0, 2.5, t);
        float e = edge(uv);
        float fit = min(asp.x, 1.0);
        float2 c = (uv - 0.5) * asp / fit;
        float r = length(c), ang = atan2(c.y, c.x);

        // Plasma that curls around the middle and slowly turns.
        float2 q = rot2(c, 0.5 * sin(t * 0.25) + r * 0.6) * 2.2;
        float2 w = float2(fbm(q + float2(t * 0.22, 0.0)), fbm(q + float2(5.2, t * 0.27)));
        float plasma = fbm(q + 2.4 * w + float2(0.0, -t * 0.18));
        float rim = smoothstep(0.2, 1.0, e);
        float mist = rim * (0.35 + 0.95 * plasma);

        // Thin, bright energy threads where the plasma crosses a level.
        float th1 = exp(-sq((plasma - 0.52) / 0.03));
        float th2 = exp(-sq((fbm(q * 1.6 + 3.0 * w + float2(t * 0.3, 1.3)) - 0.5) / 0.028));
        float threads = (th1 + 0.8 * th2) * (0.2 + 1.1 * rim);

        // Turning hexagon sigils: three outlines, a tiny one and spokes.
        float pulse = 0.75 + 0.25 * sin(t * 3.0);
        float h1 = hexLine(rot2(c, t * 0.16), 0.33);
        float h2 = hexLine(rot2(c, -t * 0.22 + 0.5236), 0.33);
        float h3 = hexLine(rot2(c, t * 0.3), 0.18);
        float sigil = 1.2 * exp(-sq(h1 / 0.004)) + 1.2 * exp(-sq(h2 / 0.004)) + 0.9 * exp(-sq(h3 / 0.003));
        sigil += 0.7 * exp(-sq((r - 0.43) / 0.003)) + 0.5 * exp(-sq((r - 0.46) / 0.0022));
        float spokes = pow(max(0.0, cos((ang + t * 0.12) * 6.0)), 40.0) * exp(-sq((r - 0.38) / 0.05));
        sigil += 0.8 * spokes;
        float sweep = fract(ang / 6.2831853 + 0.25);
        sigil *= smoothstep(sweep - 0.02, sweep, t / 2.0) * pulse;
        for (int k = 0; k < 2; k++) {
            float ph = fract(t / 2.4 + float(k) * 0.5);
            sigil += exp(-sq((r - (0.46 + ph * 0.7)) / (0.004 + 0.02 * ph))) * (1.0 - ph) * 0.5 * smoothstep(1.0, 2.5, t);
        }

        // Small hexagons breaking loose and floating up.
        float hexes = 0.0;
        for (int l = 0; l < 2; l++) {
            float sc = 3.0 + float(l) * 2.2;
            float2 g = c * sc + float2(0.0, t * (0.25 + float(l) * 0.15));
            float2 cc = floor(g), f = fract(g) - 0.5;
            float h = hash(cc + 7.0 + float(l) * 3.0);
            float alive = step(0.82, h);
            float tw = 0.5 + 0.5 * sin(t * 2.0 + h * 40.0);
            float hs = 0.12 + 0.1 * hash(cc + 1.3);
            hexes += alive * tw * exp(-sq(hexLine(rot2(f, h * 6.0 + t * 0.5), hs) / 0.012)) * rim;
        }

        // Red sparks orbiting inward.
        float sparks = 0.0;
        for (int k = 0; k < 30; k++) {
            float h = hash(float2(float(k), 17.0));
            float life = fract(t * (0.15 + 0.12 * h) + h);
            float rad = mix(1.1, 0.3, life);
            float an = h * 6.2831853 + life * 4.0;
            float2 sp = float2(cos(an), sin(an)) * rad * float2(fit < 1.0 ? 0.62 : 1.0, 1.0);
            float2 dd = c - sp;
            sparks += exp(-dot(dd, dd) * 7000.0) * sin(life * 3.14159) * 1.5 + exp(-dot(dd, dd) * 700.0) * sin(life * 3.14159) * 0.12;
        }
        sparks *= smoothstep(0.4, 2.0, t);

        float energy = (threads * 0.9 + hexes * 0.8) * grow;
        float3 dark = float3(0.2, 0.0, 0.03), red = float3(0.95, 0.05, 0.14), hot = float3(1.0, 0.55, 0.68);
        float3 fcol = dark + red * (mist * 0.9 + energy * 0.7) + hot * (energy * energy * 0.5);
        float fireA = saturate(mist * 0.85 + energy * 0.8) * grow;
        float3 glowc = red * 1.1 + hot * 0.35;
        float lines = saturate(sigil + sparks);

        if (u.live > 0.5) {
            float k = 0.012 * grow * rim;
            float3 base = scr(s, uv + k * float2(cos(ang + t * 0.6), sin(ang + t * 0.6)));
            float lum = dot(base, float3(0.3, 0.59, 0.11));
            base = mix(base, lum * float3(1.0, 0.35, 0.42), 0.7 * grow);
            return outLive(saturate(mix(base, fcol, fireA * 0.9) + glowc * lines), max(grow, fireA), u);
        }
        float shade = smoothstep(0.3, 1.1, e) * 0.55 * grow;
        float a = max(fireA, shade);
        float3 col = mix(float3(0.06, 0.0, 0.01), fcol, fireA / max(a, 1e-3));
        float3 lit = mix(col, glowc, lines / max(a + lines, 1e-3));
        return out(lit, a + lines, u);
    }

    // ---- Sorcerer magic: golden-orange mandalas, a turning sigil and a shower of sling-ring sparks. ----

    // Distance to the outline of a regular n-sided polygon with inner radius `rad`.
    float polyLine(float2 c, float n, float rad, float rot) {
        float r = length(c), a = atan2(c.y, c.x) - rot, sec = 6.2831853 / n;
        float x = a + sec * 0.5;
        x = sec * fract(x / sec) - sec * 0.5;
        return abs(r * cos(x) - rad * cos(sec * 0.5));
    }

    // One mandala, radius about 0.47 around the origin.
    float mandala(float2 c, float t, float seed) {
        float r = length(c), ang = atan2(c.y, c.x);
        float m = 1.2 * exp(-sq((r - 0.47) / 0.004)) + 0.8 * exp(-sq((r - 0.44) / 0.0025))
                + 0.9 * exp(-sq((r - 0.31) / 0.003)) + 0.6 * exp(-sq((r - 0.12) / 0.003));
        // Tick ring and a dashed ring turning the other way.
        float tick = step(0.55, fract((ang + t * 0.1) * 48.0 / 6.2831853));
        m += 0.7 * tick * exp(-sq((r - 0.415) / 0.011));
        float dash = step(0.35, fract((ang - t * 0.22) * 12.0 / 6.2831853));
        m += 0.9 * dash * exp(-sq((r - 0.345) / 0.005));
        // Hexagram of two turning triangles, an octagon and a turning square in the heart.
        float tri = min(polyLine(c, 3.0, 0.15, t * 0.2), polyLine(c, 3.0, 0.15, t * 0.2 + 1.0471976)) ;
        m += 1.3 * exp(-sq(tri / 0.0035)) * step(r, 0.31);
        m += 0.9 * exp(-sq(polyLine(c, 8.0, 0.2, -t * 0.3) / 0.003)) * step(r, 0.24);
        m += 0.8 * exp(-sq(polyLine(c, 4.0, 0.07, t * 0.5) / 0.0025));
        // Sigil marks in a band: an upright stroke with a crossbar at a changing height.
        float seg = 24.0, pos = (fract(ang / 6.2831853 + t * 0.012) ) * seg;
        float n = floor(pos), lx = fract(pos) - 0.5, ly = (r - 0.375) / 0.025;
        if (ly > 0.0 && ly < 1.0) {
            float h = hash(float2(n, seed));
            float bar = exp(-sq(lx / 0.05)) * step(0.08, ly) * step(ly, 0.92);
            float crossb = exp(-sq((ly - (0.25 + 0.5 * h)) / 0.09)) * step(abs(lx), 0.28);
            float diag = exp(-sq((ly - 0.5 - lx * (h - 0.5) * 2.0) / 0.09)) * step(0.5, h) * step(abs(lx), 0.3);
            m += 0.8 * (bar + crossb * 0.8 + diag * 0.7);
        }
        return m;
    }

    fragment float4 sorcerermagic(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, asp = u.size / u.size.y;
        float t = u.time;
        float grow = smoothstep(0.0, 2.5, t);
        float e = edge(uv);
        float fit = min(asp.x, 1.0);
        float2 c = (uv - 0.5) * asp / fit;
        float r = length(c);

        // The big mandala behind the text, and two small ones turning the other way.
        float draw = smoothstep(0.0, 2.0, t);
        float sweep = fract(atan2(c.y, c.x) / 6.2831853 + 0.25);
        float reveal = smoothstep(sweep - 0.02, sweep, t / 1.6);
        float pulse = 0.8 + 0.2 * sin(t * 2.6);
        float m = mandala(c, t, 3.0) * reveal * pulse;
        float2 s1 = (float2(0.16, 0.12) - 0.5) * asp / fit, s2 = (float2(0.86, 0.88) - 0.5) * asp / fit;
        float sm = 0.45 * mandala((c - s1) * 2.6, -t * 1.3, 8.0) + 0.45 * mandala((c - s2) * 2.2, -t, 5.0);
        m += sm * draw;

        // A warm glow behind the rings, and fire-lit edges.
        float glow = exp(-sq((r - 0.4) / 0.14)) * 0.16 * draw;
        float fl = fbm(c * 3.0 + float2(0.0, -t * 0.7));
        float edgeFire = smoothstep(0.55, 1.1, e + (fl - 0.5) * 0.5) * (0.6 + 0.6 * fl) * grow;

        // Sparks thrown off the turning ring, flying out with a short streak.
        float sparks = 0.0;
        for (int k = 0; k < 44; k++) {
            float h = hash(float2(float(k), 29.0));
            float life = fract(t * (0.35 + 0.4 * h) + hash(float2(float(k), 3.0)));
            float a0 = h * 6.2831853 + t * 0.7;
            float2 dir = float2(cos(a0 + 0.9), sin(a0 + 0.9)) * 0.55 + float2(cos(a0), sin(a0)) * 0.9 + float2(0.0, 0.25 * life);
            float2 sp = float2(cos(a0), sin(a0)) * 0.46 + dir * life * 0.55;
            float dd = segDist(c, sp, sp - normalize(dir) * (0.025 + 0.05 * (1.0 - life)));
            sparks += exp(-dd * dd * 90000.0) * (1.0 - life) * 1.3 + exp(-dd * dd * 2500.0) * (1.0 - life) * 0.12;
        }
        sparks *= smoothstep(0.3, 1.6, t);

        float3 orange = float3(1.0, 0.5, 0.06), gold = float3(1.0, 0.82, 0.32), ember = float3(0.85, 0.2, 0.02);
        float3 fcol = mix(float3(0.12, 0.03, 0.0), ember, smoothstep(0.0, 0.5, edgeFire));
        fcol = mix(fcol, orange, smoothstep(0.5, 1.0, edgeFire));
        float fireA = saturate(edgeFire) * 0.85;
        float3 lineCol = mix(orange, gold, saturate(m * 0.5)) * 1.1;
        float lines = saturate(m + glow + sparks);

        if (u.live > 0.5) {
            float sw = 0.05 * grow * exp(-r * 3.0) * sin(t * 0.6);
            float3 base = scr(s, uv + sw * float2(c.y, -c.x));
            float lum = dot(base, float3(0.3, 0.59, 0.11));
            base = mix(base, lum * float3(1.0, 0.72, 0.4), 0.7 * grow);
            return outLive(saturate(mix(base, fcol, fireA) + lineCol * lines + gold * sparks * 0.3), max(grow, fireA), u);
        }
        float shade = smoothstep(0.3, 1.1, e) * 0.5 * grow;
        float a = max(fireA, shade);
        float3 col = mix(float3(0.07, 0.02, 0.0), fcol, fireA / max(a, 1e-3));
        float3 lit = mix(col, lineCol, lines / max(a + lines, 1e-3));
        return out(lit, a + lines, u);
    }


    // Frozen: looking through a thick, uneven sheet of ice (in the style of
    // No Man's Sky's freezing storms). Icy cyan tint, smeared refraction,
    // a soft snowy rim and tiny ice specks.
    fragment float4 frozen(V in [[stage_in]], constant U& u [[buffer(0)]],
                           texture2d<float> frost [[texture(0)]], texture2d<float> iceN [[texture(1)]],
                           texture2d<float> s [[texture(2)]]) {
        constexpr sampler mir(address::mirrored_repeat, filter::linear);
        float2 uv = in.uv, asp = u.size / u.size.y, p = uv * asp;
        float t = u.time;
        float amount = smoothstep(0.0, 4.0, t);                          // ice forms over ~4 s

        // Soft snowy rim around an oval window.
        float2 c = (uv - 0.5) * float2(1.0, 1.15);
        float rimD = length(c) * 1.55 + (fbm(p * 2.5) - 0.5) * 0.35 + (fbm(p * 9.0) - 0.5) * 0.1;
        float rim = smoothstep(0.45 + 0.35 * (1.0 - amount), 0.98, rimD);
        float crystals = dot(frost.sample(mir, p * 0.7).rgb, float3(0.3, 0.59, 0.11));
        rim = saturate(rim * (0.8 + 0.4 * crystals));

        // Uneven ice surface: stretched ripples smear the picture in streaks.
        float2 sp = float2(p.x * 1.2 + p.y * 0.5, p.y * 0.35 - p.x * 0.15);
        float3 nA = iceN.sample(mir, sp * 1.8).xyz * 2.0 - 1.0;
        float2 streak = float2(fbm(float2(p.x * 2.0, p.y * 14.0)), fbm(float2(p.x * 2.0 + 7.0, p.y * 14.0 + 3.0))) - 0.5;
        float2 bend = (nA.xy * 0.010 + streak * 0.018) * amount * (0.6 + 0.6 * rim);

        float3 tint = float3(0.55, 0.80, 0.88);
        float3 snow = float3(0.86, 0.94, 0.97);
        float specks = step(0.997, hash(floor(uv * u.size / 2.0))) * amount;

        if (u.live > 0.5) {
            float3 base = blurScr(s, uv + bend, 2.0 + 6.0 * rim, u.size);
            float lum = dot(base, float3(0.3, 0.59, 0.11));
            // Wash the picture into pale icy cyan, lifting the shadows.
            float3 iced = mix(base, lum * tint * 1.25 + tint * 0.18, 0.75);
            iced = mix(base, iced, amount);
            float3 col = mix(iced, snow, rim * 0.92) + specks * 0.3;
            return outLive(saturate(col), max(amount, rim), u);
        }
        // Without the screen: a cold cyan veil, snowy rim and specks on top.
        float a = amount * 0.45 + rim * 0.9 + specks * 0.4;
        float3 col = mix(tint, snow, saturate(rim));
        return out(col, a * u.strength / 0.72, u);
    }

    fragment float4 damaged(V in [[stage_in]], constant U& u [[buffer(0)]],
                            texture2d<float> cracks [[texture(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, aspect = u.size / u.size.y;
        float t = u.time;
        float k = floor(t / 1.6), since = t - k * 1.6;
        float ang = hash(float2(k, 3)) * 6.2831;
        float2 from = 0.5 + float2(cos(ang), sin(ang)) * 0.6;
        float hit = exp(-since * 3.0);
        float dir = saturate(1.0 - length((uv - from) * aspect) / 1.2);
        float heart = pow(0.5 - 0.5 * cos(t * 6.2831 * 1.1), 3.0);
        float e = edge(uv) + (fbm(uv * 5) - 0.5) * 0.3;
        float vig = smoothstep(0.5, 1.05, e);
        float3 blood = mix(float3(0.35, 0, 0), float3(0.85, 0.02, 0.02), vig);
        float a = vig * (0.55 + 0.25 * heart) + dir * dir * hit * 0.7;
        float c = 1.0 - cracks.sample(rep, uv * aspect * 0.9).r;
        float crackMask = smoothstep(0.75, 0.3, length((uv - float2(0.12, 0.85)) * aspect))
                        + smoothstep(0.6, 0.2, length((uv - float2(0.9, 0.12)) * aspect));
        float crack = smoothstep(0.25, 0.7, c) * saturate(crackMask) * saturate(u.time / 1.0);
        float3 col = mix(blood, float3(1), crack * 0.8);
        float alpha = max(a, crack * 0.85) * u.strength;
        if (u.live > 0.5) {
            // Dazed: double vision and blur that spike with each hit.
            float daze = hit * 0.7 + vig * 0.4;
            float2 off = float2(0.008, 0.003) * daze;
            float3 base = mix(blurScr(s, uv, 10.0 * daze, u.size), scr(s, uv + off), 0.4 * hit);
            return outLive(mix(base, col, saturate(alpha)), max(daze, saturate(alpha)), u);
        }
        return out(col, alpha, u);
    }

    fragment float4 oldtv(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, px = uv * u.size;
        float t = u.time;
        // Fresh random grain on every pixel, every frame (no repeating pattern).
        float seed = fract(t * 7.123) * 1000.0;
        float grain = hash(px + seed) * 0.6 + hash(floor(px / 2) + seed * 1.7) * 0.4;
        float lines = 0.75 + 0.25 * sin(px.y * 3.14159 * 0.5);
        float roll = fract(t * 0.15);
        float band = exp(-pow((uv.y - roll) * 7.0, 2.0));
        float jitter = (vnoise(float2(px.y * 0.05, t * 40)) - 0.5) * (0.6 + 6.0 * band);
        float flicker = 0.9 + 0.1 * vnoise(float2(t * 25, 1));
        float vig = smoothstep(0.6, 1.2, edge(uv));
        if (u.live > 0.5) {
            // A real CRT: curved glass, bleeding colours, jittering lines, washed-out picture.
            float2 cc = uv - 0.5;
            float2 cuv = 0.5 + cc * (1.0 + dot(cc, cc) * 0.12) + float2(jitter / u.size.x, 0);
            float3 base = float3(scr(s, cuv + float2(1.5 / u.size.x, 0)).r, scr(s, cuv).g, scr(s, cuv - float2(1.5 / u.size.x, 0)).b);
            base = mix(base, float3(dot(base, float3(0.3, 0.59, 0.11))), 0.45) * float3(1.0, 0.96, 0.85);
            base = base * lines * flicker + (grain - 0.5) * 0.28 + band * 0.08;
            float outside = step(1.0, max(abs(cuv.x - 0.5), abs(cuv.y - 0.5)) * 2.0);
            base = mix(base, float3(0), max(vig * 0.85, outside));
            return outLive(base, 1.0, u);
        }
        float3 col = mix(float3(grain), float3(0), vig);
        float a = (0.12 + 0.3 * grain) * lines * flicker + band * 0.15;
        return out(col + band * 0.2, max(a, vig * 0.85) * u.strength, u);
    }

    // One writhing lightning bolt from a to b. Both ends sit outside the screen,
    // so no bolt ever visibly starts or stops in mid-air.
    float arc(float2 p, float2 a, float2 b, float t, float seed) {
        float2 ab = b - a; float L = length(ab); float2 dir = ab / L, side = float2(-dir.y, dir.x);
        float sc = dot(p - a, dir) / L;
        float k = sc * L;                                     // distance along the bolt
        // Big slow bends, medium zig-zags and fine crackle, all moving smoothly.
        float off = (fbm(float2(k * 2.5 + seed, t * 3.0)) - 0.5) * 0.30
                  + (fbm(float2(k * 9.0 + seed * 3.1, t * 9.0)) - 0.5) * 0.07
                  + (vnoise(float2(k * 45.0 + seed, t * 30.0)) - 0.5) * 0.012;
        float d = abs(dot(p - a, side) - off);
        float core = 0.0009 / (d + 0.0006);
        float halo = 0.01 / (d * 10.0 + 0.02);
        return core + halo * 0.3;
    }

    // A point on the border of the screen, pushed a little outside it.
    float2 borderPoint(float side, float pos, float2 asp) {
        float out = 0.08;
        if (side < 1) return float2(pos * asp.x, -out);
        if (side < 2) return float2(asp.x + out, pos);
        if (side < 3) return float2(pos * asp.x, 1 + out);
        return float2(-out, pos);
    }

    fragment float4 overload(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, asp = u.size / u.size.y, p = uv * asp;
        float t = u.time;
        float3 blue = float3(0.45, 0.75, 1.0);
        float lit = 0;
        for (int k = 0; k < 3; k++) {
            // Each strike lives ~0.8 s and runs from one screen edge to another.
            float life = 0.6 + 0.4 * hash(float2(k, 9));
            float phase = t / life + k * 0.41, id = floor(phase), f = fract(phase);
            float env = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.55, 1.0, f));
            float flick = 0.55 + 0.45 * vnoise(float2(t * 35.0, k));
            float s1 = floor(hash(float2(id, k)) * 4);
            float s2 = fmod(s1 + 1 + floor(hash(float2(id, k + 5)) * 3), 4.0);   // a different edge
            float2 a = borderPoint(s1, 0.1 + 0.8 * hash(float2(id, k + 20)), asp);
            float2 b = borderPoint(s2, 0.1 + 0.8 * hash(float2(id, k + 40)), asp);
            lit += arc(p, a, b, t, id * 13.0 + k) * env * flick;
        }
        float e = edge(uv);
        float glow = smoothstep(0.7, 1.15, e + (fbm(p * 6 + t * 2) - 0.5) * 0.25) * (0.5 + 0.5 * vnoise(float2(t * 12, 5)));
        float3 col = mix(blue, float3(1), saturate(lit - 0.6));
        float a = glow * 0.4 + saturate(lit);
        // A faint blue flash over everything while a strike is bright.
        float flash = saturate(lit) * 0.0 + 0.06 * saturate(max(0.0, lit - 2.0));
        if (u.live > 0.5) {
            float shake = saturate(lit) * 0.003;
            float3 base = scr(s, uv + float2(vnoise(float2(t * 50, 1)) - 0.5, vnoise(float2(t * 50, 2)) - 0.5) * shake);
            // Blue halo darkens light windows so the white core still shows on them.
            float3 c = mix(base, float3(0.15, 0.35, 0.9), saturate(a) * 0.55) + col * saturate(lit - 0.3);
            return outLive(c, saturate(a + lit), u);
        }
        return out(col, (a + flash) * u.strength, u);
    }

    fragment float4 water(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, asp = u.size / u.size.y, p = uv * asp;
        float t = u.time;
        float level = 1.0 - (u.percent / 100.0) * 0.9 * smoothstep(0.0, 3.0, t) * u.fade;
        // Several overlapping swells for a natural surface.
        float x = p.x;
        float h = sin(x * 5.1 + t * 1.3) * 0.010 + sin(x * 9.7 - t * 1.9) * 0.006 + sin(x * 21.0 + t * 3.1) * 0.0025
                + (fbm(float2(x * 3, t * 0.6)) - 0.5) * 0.02;
        float surf = level + h;
        float below = smoothstep(surf - 0.0015, surf + 0.0015, uv.y);
        float depth = saturate((uv.y - surf) / max(0.05, 1.0 - surf));
        // Caustics: bright net from two drifting voronoi layers.
        float2 c1 = voronoi(p * 7 + float2(t * 0.25, t * 0.15));
        float2 c2 = voronoi(p * 11 - float2(t * 0.2, -t * 0.1));
        // Soft ridged noise instead of hard cells, so the light net looks liquid.
        float2 w = float2(fbm(p * 3 + t * 0.2), fbm(p * 3 - t * 0.17)) * 1.5;
        float r1 = 1.0 - abs(fbm(p * 6 + w + t * 0.15) * 2 - 1);
        float r2 = 1.0 - abs(fbm(p * 9 - w + float2(3, 7) - t * 0.12) * 2 - 1);
        float caus = pow(r1, 10.0) * 0.8 + pow(r2, 12.0) * 0.6;
        caus *= (1.0 - depth * 0.7);
        float3 tint = u.kind < 0.5 ? float3(0.1, 0.55, 0.6) : float3(0.75, 0.45, 0.15);
        // Bubbles: perfectly round spheres that sway as a whole and gently pulse while rising.
        float bub = 0;
        float2 g = float2(p.x * 22, p.y * 22 + t * 3.0);
        float2 cell = floor(g);
        float id = hash(cell + 11);
        float sway = sin(t * 3.5 + id * 6.28) * 0.12;
        float2 f = fract(g) - 0.5 - float2((hash2(cell).x - 0.5) * 0.3 + sway, 0);
        float r = (0.06 + 0.09 * hash(cell + 2)) * (1.0 + 0.08 * sin(t * 12.0 + id * 20.0));
        float on = step(0.88, hash(cell + 7));
        float dd = length(f);
        bub = on * (smoothstep(r, r - 0.03, dd) * 0.2                          // body
                  + smoothstep(0.02, 0.0, abs(dd - r)) * 0.7                     // rim
                  + smoothstep(r * 0.35, 0.0, length(f + float2(r * 0.35, r * 0.4))) * 0.8);  // highlight
        float meniscus = exp(-abs(uv.y - surf) * 600.0);
        if (u.live > 0.5) {
            // Refraction: the screen bends with the waves and darkens with depth.
            float2 bend = float2(cos(x * 9.7 - t * 1.9), sin(p.y * 12 + t * 1.5)) * 0.004
                        + float2(c1.x - 0.5, c2.x - 0.5) * 0.006;
            float3 base = scr(s, uv + bend * below);
            float3 wet = mix(base, base * tint * 1.6, 0.35 + 0.4 * depth) * (1.0 - depth * 0.35) + caus * 0.25;
            float3 c = mix(base, wet, below) + (bub * below + meniscus) * 0.8;
            return outLive(c, below + meniscus, u);
        }
        float3 col = mix(tint * 1.3, tint * 0.5, depth) + caus * 0.35 + bub;
        float a = below * (0.3 + 0.3 * depth) + bub * below * 0.6 + meniscus * 0.8;
        return out(col + meniscus, a, u);
    }

    fragment float4 lightsout(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, aspect = u.size / u.size.y;
        float dark = 0.93 * saturate(0.35 + u.time / 6.0);
        float2 c = u.cursor / u.size;
        float d = length((uv - c) * aspect);
        float flick = 0.97 + 0.03 * vnoise(float2(u.time * 14, 4));
        float beam = smoothstep(0.13 * flick, 0.33, d);
        float grain = hash(uv * u.size + fract(u.time * 7.1) * 500) * 0.05;
        return out(float3(0.0, 0.0, 0.02), beam * dark + grain * beam, u);
    }

    fragment float4 glitch(V in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> s [[texture(2)]]) {
        float2 uv = in.uv, px = uv * u.size;
        float t = u.time;
        float tick = floor(t * 14);
        // Bursts of corruption with calm gaps between.
        float burst = smoothstep(0.55, 0.75, vnoise(float2(t * 2.2, 3)));
        float bandH = 8 + 60 * hash(float2(tick, 1));
        float row = floor(px.y / bandH);
        float tear = step(1.0 - 0.35 * burst, hash(float2(row, tick)));
        float shift = (hash(float2(row, tick + 5)) - 0.5) * 0.15 * tear;
        float2 blk = floor(px / float2(64, 24));
        float block = step(1.0 - 0.06 * burst, hash(blk + tick * 1.3));
        float split = (0.002 + 0.01 * burst) * (1.0 + 3.0 * tear);
        float scan = 0.04 * sin(px.y * 2.0 + t * 30);
        if (u.live > 0.5) {
            float2 g = uv + float2(shift, 0);
            if (block > 0.5) g += (hash2(blk + tick) - 0.5) * 0.05;
            float3 base = float3(scr(s, g + float2(split, 0)).r, scr(s, g).g, scr(s, g - float2(split, 0)).b);
            if (block > 0.5 && hash(blk + 9) > 0.6) base = 1.0 - base;              // inverted block
            base = floor(base * (8.0 - 5.0 * block)) / (8.0 - 5.0 * block) + scan; // colour crush
            float active = saturate(tear + block + burst * 0.4 + 0.08);
            return outLive(base, active, u);
        }
        float ch = floor(hash(float2(row, tick + 3)) * 3);
        float3 col = ch < 1 ? float3(1, 0.1, 0.3) : ch < 2 ? float3(0.1, 1, 0.8) : float3(0.3, 0.4, 1);
        float xs = hash(float2(row, tick + 1)), xw = 0.1 + 0.5 * hash(float2(row, tick + 2));
        float slice = tear * step(xs, uv.x) * step(uv.x, xs + xw);
        return out(mix(col, float3(1), block * 0.5), (slice * 0.5 + block * 0.6 + abs(scan)) * u.strength, u);
    }
    """
}

// MARK: - Live screen picture

import ScreenCaptureKit

/// Streams one display (without ChargeAlarm's own windows) into a Metal texture.
final class ScreenFeed: NSObject, SCStreamOutput {
    private var stream: SCStream?
    private var cache: CVMetalTextureCache?
    private let lock = NSLock()
    private var latest: (MTLTexture, CVMetalTexture)?
    private let queue = DispatchQueue(label: "chargealarm.screenfeed")

    static var allowed: Bool { CGPreflightScreenCaptureAccess() }

    var texture: MTLTexture? { lock.lock(); defer { lock.unlock() }; return latest?.0 }

    init(device: MTLDevice, screen: NSScreen) {
        super.init()
        CVMetalTextureCacheCreate(nil, nil, device, nil, &cache)
        guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID else { return }
        let scale = screen.backingScaleFactor, size = screen.frame.size
        SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: true) { [weak self] content, _ in
            guard let self, let content, let display = content.displays.first(where: { $0.displayID == id }) else { return }
            let me = content.applications.filter { $0.processID == ProcessInfo.processInfo.processIdentifier }
            let filter = SCContentFilter(display: display, excludingApplications: me, exceptingWindows: [])
            let config = SCStreamConfiguration()
            config.width = Int(size.width * scale)
            config.height = Int(size.height * scale)
            config.pixelFormat = kCVPixelFormatType_32BGRA
            config.minimumFrameInterval = CMTime(value: 1, timescale: 30)
            config.showsCursor = false
            config.queueDepth = 3
            let stream = SCStream(filter: filter, configuration: config, delegate: nil)
            do {
                try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: self.queue)
                stream.startCapture { error in if let error { NSLog("ChargeAlarm screen feed: \(error)") } }
                self.stream = stream
            } catch { NSLog("ChargeAlarm screen feed: \(error)") }
        }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, let cache, let pixels = CMSampleBufferGetImageBuffer(buffer) else { return }
        var cv: CVMetalTexture?
        CVMetalTextureCacheCreateTextureFromImage(nil, cache, pixels, nil, .bgra8Unorm,
                                                  CVPixelBufferGetWidth(pixels), CVPixelBufferGetHeight(pixels), 0, &cv)
        guard let cv, let tex = CVMetalTextureGetTexture(cv) else { return }
        lock.lock(); latest = (tex, cv); lock.unlock()
    }

    func stop() {
        stream?.stopCapture(completionHandler: nil)
        stream = nil
    }
}

/// A transparent Metal view that draws one shader effect.
final class ShaderEffectView: MTKView, MTKViewDelegate {
    private struct Uniforms { var size: SIMD2<Float>; var time, strength, fade, kind, percent, live: Float; var cursor: SIMD2<Float> }

    private static var library: MTLLibrary?
    private var pipeline: MTLRenderPipelineState?
    private var queue: MTLCommandQueue?
    private var textures: [MTLTexture] = []
    private var blank: MTLTexture?
    private var feed: ScreenFeed?
    private let effect: ScreenEffect
    private let kind: AlertKind
    private let percent: Int
    private let started: Date
    var endedAt: Date?

    init?(effect: ScreenEffect, kind: AlertKind, percent: Int, started: Date, screen: NSScreen, live: Bool) {
        guard ShaderEffects.supported.contains(effect),
              let device = MTLCreateSystemDefaultDevice() else { return nil }
        self.effect = effect
        self.kind = kind
        self.percent = percent
        self.started = started
        super.init(frame: .zero, device: device)
        do {
            if Self.library == nil { Self.library = try device.makeLibrary(source: ShaderEffects.source, options: nil) }
            let name: String
            switch effect {
            case .danger: name = "danger"
            case .radiation: name = "radiation"
            case .frozen: name = "frozen"
            case .oldTV: name = "oldtv"
            case .overload: name = "overload"
            case .water: name = "water"
            case .lightsOut: name = "lightsout"
            case .glitch: name = "glitch"
            case .darkMagic: name = "darkmagic"
            case .chaosMagic: name = "chaosmagic"
            case .sorcererMagic: name = "sorcerermagic"
            default: name = "damaged"
            }
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = Self.library?.makeFunction(name: "vmain")
            d.fragmentFunction = Self.library?.makeFunction(name: name)
            d.colorAttachments[0].pixelFormat = .bgra8Unorm
            pipeline = try device.makeRenderPipelineState(descriptor: d)
            let loader = MTKTextureLoader(device: device)
            let files = effect == .frozen ? ["frost", "ice-normal"] : effect == .damaged ? ["cracks"] : []
            textures = try files.map { file in
                guard let url = Bundle.main.urls(forResourcesWithExtension: nil, subdirectory: nil)?
                    .first(where: { $0.deletingPathExtension().lastPathComponent == file })
                else { throw CocoaError(.fileNoSuchFile) }
                return try loader.newTexture(URL: url, options: [.SRGB: false])
            }
        } catch {
            NSLog("ChargeAlarm shader effect unavailable: \(error)")
            return nil
        }
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: 1, height: 1, mipmapped: false)
        blank = device.makeTexture(descriptor: td)
        // Lights out never needs the screen; everything else can use it when allowed.
        if live, effect != .lightsOut, ScreenFeed.allowed { feed = ScreenFeed(device: device, screen: screen) }
        queue = device.makeCommandQueue()
        colorPixelFormat = .bgra8Unorm
        clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        layer?.isOpaque = false
        preferredFramesPerSecond = 30
        delegate = self
    }

    required init(coder: NSCoder) { fatalError() }

    deinit { feed?.stop() }

    func stopFeed() { feed?.stop() }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    /// Mouse position in drawable pixels, top-left origin.
    private func cursorPoint() -> SIMD2<Float> {
        guard let window else { return SIMD2(Float(drawableSize.width) / 2, Float(drawableSize.height) / 2) }
        let m = NSEvent.mouseLocation, f = window.frame
        let sx = drawableSize.width / max(1, f.width), sy = drawableSize.height / max(1, f.height)
        return SIMD2(Float((m.x - f.minX) * sx), Float((f.maxY - m.y) * sy))
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

    func draw(in view: MTKView) {
        guard let pipeline, let queue, let pass = currentRenderPassDescriptor, let drawable = currentDrawable,
              let buffer = queue.makeCommandBuffer(),
              let encoder = buffer.makeRenderCommandEncoder(descriptor: pass) else { return }
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        let time = still ? 10 : Date().timeIntervalSince(started)
        let fade = endedAt.map { max(0, 1 - Date().timeIntervalSince($0) / (effect == .water ? 1.1 : 0.4)) } ?? min(1, time / 0.5)
        let screenTexture = feed?.texture
        var u = Uniforms(size: SIMD2(Float(drawableSize.width), Float(drawableSize.height)),
                         time: Float(time), strength: Float(min(1, 0.6 + time / 50)), fade: Float(fade),
                         kind: kind == .full ? 0 : 1, percent: Float(percent),
                         live: screenTexture == nil ? 0 : 1, cursor: cursorPoint())
        encoder.setRenderPipelineState(pipeline)
        encoder.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 0)
        for i in 0..<2 { encoder.setFragmentTexture(i < textures.count ? textures[i] : blank, index: i) }
        encoder.setFragmentTexture(screenTexture ?? blank, index: 2)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        buffer.present(drawable)
        buffer.commit()
    }
}
