uniform float p_meteors; // @label("Meteors") @range(0.2, 1.0) @default(0.85)
uniform float p_size;    // @label("Size") @range(0.6, 1.6) @default(1.0)
uniform float p_sparks;  // @label("Sparks") @range(0.0, 2.0) @default(1.0)
uniform float p_shake;   // @label("Impact light") @range(0.0, 2.0) @default(1.0)
// @detail("Low", "Medium", "High") @default(2)

// ---- Meteor shower: burning rocks that break up as they fall, and hit the land with a blast of debris. ----
// Lengths are in parts of the width of the screen, and y goes down.

// The height of a mountain ridge at x.
float meteorshower_ridge(float x, float seed) {
    return 0.6 * vnoise(vec2(x * 3.0 + seed, seed)) + 0.27 * vnoise(vec2(x * 8.0, seed + 2.0)) + 0.1 * vnoise(vec2(x * 24.0, seed + 5.0));
}

// From dark red to orange, yellow and white, by heat.
vec3 meteorshower_fire(float heat) { return 1.0 - exp(-max(heat, 0.0) * vec3(2.9, 0.92, 0.24)); }

// The heat of one falling meteor. along is the distance behind its head, off the distance to the side,
// trod how far along its path the place is, so that what it sheds stays where it was left.
float meteorshower_fall(float along, float off, float trod, float size, float reach, float seed, float t, float sparks, float fine) {
    float heat = 0.0, back = max(along, 0.0), fade = exp(-back / reach * 2.6);
    if (abs(off) < size * 5.0 && along > -size * 3.0) {
        // Ragged tongues of flame, torn backwards, around a thin white-hot line.
        float torn = vnoise(vec2(trod * 26.0 + t * 7.0, off / size * 1.3 + seed)) + 0.5 * vnoise(vec2(trod * 60.0 + t * 15.0, off / size * 2.6 + seed));
        float wob = (vnoise(vec2(trod * 15.0 + t * 2.0, seed)) - 0.5) * size * 1.1 * sat(back * 5.0);
        float wide = size * (0.62 + 0.9 * back / reach), across = (off + wob) / wide;
        heat += 1.5 * exp(-across * across) * smoothstep(0.35, 1.05, torn + 0.55 * fade) * fade * smoothstep(-size * 0.6, size * 0.5, along);
        heat += 3.2 * exp(-sq((off + wob * 0.5) / (size * 0.24 + fine))) * exp(-back / reach * 5.5) * smoothstep(-size * 0.5, 0.0, along);
        // The head: a bright bow of air in front of the rock.
        float d = length(vec2(along * (along < 0.0 ? 1.25 : 0.6), off));
        heat += 5.0 * exp(-sq(d / (size * 0.62)));
    }
    heat += 0.35 * exp(-length(vec2(along * (along > 0.0 ? 0.35 : 1.0), off)) / (size * 2.0));
    // Sparks and splinters it sheds, drifting apart as they cool.
    if (sparks > 0.0 && along > 0.0 && along < reach * 1.5) {
        for (int i = 0; i < 3; i++) {
            float fi = float(i), y = trod * (34.0 + 17.0 * fi) + fi * 0.37, row = floor(y);
            vec2 h = hash2(vec2(row, seed + fi * 7.0)), k = hash2(vec2(row + 0.5, seed + fi * 3.0));
            float to = (h.x - 0.5) * (size * 1.2 + 0.32 * back * (0.4 + k.x));
            vec2 gap = vec2(off - to, (fract(y) - 0.25 - 0.5 * h.y) / (34.0 + 17.0 * fi) * 0.42);
            float grain = fine * (0.9 + 1.5 * k.y * k.y);
            heat += sparks * step(0.35, k.x) * 3.4 * exp(-dot(gap, gap) / sq(grain)) * exp(-back / reach * (1.2 + 3.2 * h.y)) * (0.6 + 0.4 * sin(t * 30.0 * k.y + row));
        }
    }
    return heat;
}

// Debris thrown up by a blast, in slices around it. g runs from 0 to 1.
float meteorshower_debris(vec2 q, float g, float size, float seed, float fine) {
    float r = length(q);
    q.y -= 2.2 * size * g * g * sat(r / size) * sat(r / size);   // it falls back in curves
    r = length(q);
    float x = (atan(q.y, q.x) / 6.2831853 + 0.5) * 97.0, id = floor(x);
    vec2 h = hash2(vec2(id, seed));
    float lot = hash(vec2(id, seed + 9.0)), head = size * (0.2 + 0.95 * h.x * h.x) * (1.0 - exp(-4.0 * g)), back = head - r;
    float off = (fract(x) - 0.3 - 0.4 * h.y) * 6.2831853 * r / 97.0;
    return (0.6 + 3.4 * lot * lot) * smoothstep(0.35, -0.25, q.y / max(r, 1e-3)) * step(0.3, h.y) * exp(-sq(off / (fine * 1.2))) * smoothstep(-fine, fine, back) * exp(-max(back, 0.0) / (0.006 + 0.17 * size * (1.0 - g) * lot)) * sq(1.0 - g);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x, t = iTime, land = tall * 0.8;
    float fine = max(0.0013, 0.85 / iResolution.x);
    vec2 p = vec2(uv.x, uv.y * tall);
    float above = sat((land - p.y) / land);
    vec3 col = mix(vec3(0.50, 0.13, 0.07), vec3(0.028, 0.014, 0.06), smoothstep(0.0, 0.6, above));
    vec2 sky = p * 34.0, spot = floor(sky);
    float star = hash(spot);
    col += vec3(0.9, 0.85, 1.0) * step(0.955, star) * smoothstep(0.13, 0.0, length(fract(sky) - 0.5)) * smoothstep(0.2, 0.6, above) * (0.6 + 0.4 * sin(t * 2.5 + star * 700.0));

    vec2 dir = normalize(vec2(-0.5, 1.0)), side = vec2(dir.y, -dir.x);
    float heat = 0.0, flash = 0.0, blast = 0.0;
    // Far ones are small and slow. Each falls, hits the ground and starts again elsewhere.
    for (int i = 0; i < 14; i++) {
        if (DETAIL < 2 && i >= 10) break;
        if (DETAIL < 1 && i >= 7) break;
        float fi = float(i), close = 0.22 + 0.78 * sq(fract(fi * 0.382 + 0.2));
        float clock = t * (0.13 + 0.12 * close + 0.07 * hash(vec2(fi, 3.0))) + fract(fi * 0.618 + 0.3), n = floor(clock), f = fract(clock);
        vec2 k = hash2(vec2(mod(n, 91.0), fi + 40.0));
        if (k.y > p_meteors) continue;
        vec2 hit = vec2(-0.15 + 1.25 * k.x, land - 0.03 + 0.1 * close);
        float size = (0.007 + 0.021 * close) * p_size, reach = (0.22 + 0.62 * close) * (0.7 + 0.3 * p_size), seed = fi * 5.0 + mod(n, 91.0);
        float path = tall + 0.15, fall = f / 0.62;
        // The trail stays in the air for a moment after the head has hit.
        if (fall < 1.45) {
            vec2 q = p - hit;
            float trod = dot(q, dir), along = (min(fall, 1.0) - 1.0) * path - trod, late = max(fall - 1.0, 0.0);
            if (abs(dot(q, side)) < 0.3)
                heat += (fall < 1.0 ? 1.0 : exp(-late * 11.0) * smoothstep(size, -size, trod)) * meteorshower_fall(along + late * path, dot(q, side), trod, size, reach, seed, t, p_sparks, fine) * (0.55 + 0.6 * close);
        }
        if (fall > 1.0) {
            // The blast: a ball of fire that swells and cools, debris, and a flash over the whole sky.
            float g = (f - 0.62) / 0.38, dome = (0.045 + 0.15 * close) * p_size * sqrt(g);
            vec2 q = p - hit;
            float d = length(q * vec2(1.0, 1.2)), boil = fbm(q * 26.0 / (0.5 + close) + vec2(seed, 3.0 * g));
            if (d < 0.5) {
                float ball = smoothstep(dome, dome * 0.2, d + dome * 1.3 * (boil - 0.45));
                heat += (0.5 * ball + 7.0 * ball * ball * ball * smoothstep(0.25, 0.7, boil)) * pow(1.0 - g, 3.5) + 4.0 * exp(-d / (0.02 + 0.03 * close)) * exp(-g * 14.0);
                heat += p_sparks * meteorshower_debris(q, g, (0.14 + 0.3 * close) * p_size, seed, fine);
            }
            blast += exp(-d * 4.5) * pow(1.0 - g, 3.0) * close;
            flash += exp(-g * 11.0) * close;
        }
    }
    // Smoke in the sky, lit from below and by the blasts.
    float smoke = fbm(vec2(p.x * 2.4 - t * 0.05, p.y * 3.0 + t * 0.03)), thick = smoothstep(0.38, 0.85, smoke);
    col = mix(col, vec3(0.16, 0.05, 0.05) + vec3(0.7, 0.27, 0.09) * p_shake * (0.45 * blast + 0.09 * flash), thick * 0.65 * smoothstep(0.95, 0.1, above));
    col += vec3(1.0, 0.45, 0.2) * p_shake * (flash * 0.07 + blast * 0.3);

    // Two ridges: the far one hazy, the near one dark with a rim lit by the blasts.
    float h1 = land + 0.05 - 0.26 * meteorshower_ridge(p.x, 3.0);
    col = mix(col, mix(vec3(0.22, 0.06, 0.06), vec3(0.06, 0.018, 0.04), sat((p.y - h1) * 5.0)) + vec3(0.6, 0.25, 0.1) * blast * 0.4 * p_shake, smoothstep(h1 - 0.002, h1 + 0.002, p.y));
    vec3 fire = meteorshower_fire(heat * (0.8 + 0.3 * uStrength));
    col = col * (1.0 - 0.8 * fire) + fire;
    float h2 = land + 0.21 - 0.3 * meteorshower_ridge(p.x * 1.2 + 0.4, 8.0);
    float front = smoothstep(h2 - 0.0015, h2 + 0.0015, p.y);
    col = mix(col, vec3(0.022, 0.008, 0.018) + vec3(1.0, 0.42, 0.13) * (0.1 + blast * p_shake) * exp(-max(p.y - h2, 0.0) * 70.0), front);

    // Embers in the air.
    vec2 e = vec2(p.x * 13.0 - t * 0.7 + 0.5 * sin(p.y * 4.0 + t), p.y * 11.0 + t * 0.8), cell = floor(e);
    vec2 at = fract(e) - 0.3 - 0.4 * hash2(cell);
    col += meteorshower_fire(step(0.84, hash(cell + 9.0)) * 2.2 * exp(-dot(at, at) * 900.0) * (0.3 + 0.7 * uv.y) * (0.6 + 0.4 * sin(t * 9.0 + cell.x * 5.0)));
    col = sat(col);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv + 0.004 * p_shake * flash * vec2(sin(t * 60.0), cos(t * 51.0))) * 0.3, col, 0.9), 1.0); return; }
    fragColor = vec4(col, 0.92 + 0.07 * uStrength);
}
