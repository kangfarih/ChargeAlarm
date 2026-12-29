uniform float p_amount; // @label("Amount") @range(0.0, 1.5) @default(1.05)
uniform float p_swirl; // @range(0.0, 2.0) @default(1.1)

vec3 nbAces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 nbStarLayer(vec2 p, float scale, float t, float seedOffset) {
    vec2 gv = fract(p * scale) - 0.5;
    vec2 id = floor(p * scale);
    vec3 stars = vec3(0.0);

    float h1 = hash(id + seedOffset);
    if (h1 > 0.72) {
        float h2 = hash(id * 3.17 + seedOffset * 1.9);
        float h3 = hash(id * 7.31 + seedOffset * 2.7);
        vec2 offs = vec2(h2 - 0.5, h3 - 0.5) * 0.72;
        float d = length(gv - offs);

        float twinkle = 0.68 + 0.32 * sin(t * (1.8 + h1 * 2.8) + h2 * 40.0);
        float size = 0.016 + 0.020 * pow(h3, 2.0);
        float core = exp(-sq(d / size)) * 1.35 + exp(-d / (size * 2.4)) * 0.18;

        vec3 tint = mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.89, 0.72), h2);
        stars += tint * core * twinkle;
    }
    return stars;
}

vec3 nbHeroStar(vec2 p, vec2 pos, float t, float phase, vec3 tint, float boost) {
    vec2 d = p - pos;
    float r = length(d);
    float twinkle = 0.86 + 0.14 * sin(t * 1.6 + phase);

    // Pinpoint core + razor-thin 4-point JWST diffraction spikes
    float core = exp(-r * 115.0) * 1.65 + exp(-r * 30.0) * 0.22;
    float spikeH = exp(-abs(d.y) * 380.0) * exp(-abs(d.x) * 24.0);
    float spikeV = exp(-abs(d.x) * 380.0) * exp(-abs(d.y) * 24.0);
    float spikes = (spikeH + spikeV) * 0.85;

    return (vec3(1.0, 0.99, 0.97) * core + tint * spikes) * twinkle * boost;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    float minDim = max(min(uSize.x, uSize.y), 1.0);
    vec2 p = (fragCoord - 0.5 * uSize) / minDim;
    float t = uTime;

    // Gentle cosmic breathing & diagonal drift
    float breath = 0.90 + 0.10 * sin(t * 0.65);
    vec2 flow = vec2(t * 0.036, -t * 0.026);

    // Double domain-warped emission clouds
    vec2 q = vec2(
        fbm(p * 1.85 + flow + vec2(1.7, 9.2)),
        fbm(p * 1.85 - flow * 0.75 + vec2(8.3, 2.8))
    );
    vec2 r = vec2(
        fbm(p * 2.40 + q * (1.50 * p_swirl) + flow * 0.42 + vec2(5.2, 1.3)),
        fbm(p * 2.40 + q * (1.50 * p_swirl) - flow * 0.34 + vec2(2.1, 6.7))
    );

    vec2 samplePos = p * 2.15 + r * (1.60 * p_swirl) + vec2(0.0, -t * 0.015);
    float cloud = fbm(samplePos);
    float cloudShift = fbm(samplePos + vec2(0.07, -0.09));
    float backlit = sat((cloud - cloudShift) * 6.5);

    // Sculpted ionization cliffs & crisp filament ridges
    float ionRim = exp(-abs(cloud - 0.50) * 22.0) * (0.45 + 0.95 * backlit);
    float filRim = pow(sat(1.0 - abs(r.x - r.y) * 3.6), 2.8) * smoothstep(0.24, 0.74, cloud);
    float fineWisps = fbm(p * 5.4 + r * 2.4 - flow * 0.5);

    // Dark obscuring cosmic dust lanes for dramatic 3D foreground-background depth
    float dustNoise = fbm(p * 2.55 - q * 1.15 + vec2(3.9, 7.1) + flow * 0.25);
    float dustLane = smoothstep(0.47, 0.74, dustNoise) * smoothstep(0.26, 0.66, cloud);

    // Velvety obsidian-midnight indigo deep space base
    vec3 col = mix(vec3(0.007, 0.010, 0.030), vec3(0.016, 0.014, 0.045), sat(0.5 - p.y * 0.6));

    // Carina Nebula palette: sapphire/cyan cavities + magenta-rose filaments + warm gold-amber rims
    vec3 deepSapphire = vec3(0.04, 0.16, 0.52);
    vec3 electricCyan = vec3(0.08, 0.68, 0.94);
    vec3 magentaRose = vec3(0.86, 0.16, 0.50);
    vec3 softPeach = vec3(1.00, 0.58, 0.36);
    vec3 warmGold = vec3(1.00, 0.76, 0.30);
    vec3 ivoryEdge = vec3(1.00, 0.94, 0.80);

    float gasMask = smoothstep(0.24, 0.78, cloud) * breath;
    float cavityMix = smoothstep(0.30, 0.72, q.x + 0.18 * fineWisps);

    vec3 gasCol = mix(deepSapphire, electricCyan, smoothstep(0.36, 0.78, cloud) * (1.0 - cavityMix * 0.65));
    gasCol = mix(gasCol, magentaRose, cavityMix * 0.78 * smoothstep(0.32, 0.76, r.y + 0.2));

    col += gasCol * gasMask * (0.55 + 0.55 * fineWisps);
    col += mix(magentaRose, softPeach, 0.48) * filRim * 0.75 * breath;

    // Backlit golden-amber / peach ionization cliff edges
    vec3 rimCol = mix(softPeach, warmGold, backlit);
    rimCol = mix(rimCol, ivoryEdge, pow(backlit, 2.0) * 0.65);
    col += rimCol * ionRim * 0.95 * breath;

    // Apply dark obscuring dust lanes (preserving subtle backlit glow on rim)
    col = mix(col, vec3(0.010, 0.008, 0.022), dustLane * 0.84);

    // Multi-scale crisp twinkling pinpoint stars (dimmed behind thick dust)
    float starVis = 1.0 - dustLane * 0.76;
    col += nbStarLayer(p, 26.0, t, 11.3) * starVis * 0.95;
    col += nbStarLayer(p + vec2(0.37, 0.19), 46.0, t, 37.9) * starVis * 0.75;

    // 3 tiny hero stars with razor-thin 4-point JWST diffraction spikes (placed away from center text)
    col += nbHeroStar(p, vec2(-0.27, -0.58), t, 0.4, vec3(0.75, 0.90, 1.0), 0.95);
    col += nbHeroStar(p, vec2(0.28, -0.34), t, 2.1, vec3(1.0, 0.88, 0.70), 0.88);
    col += nbHeroStar(p, vec2(-0.24, 0.54), t, 4.3, vec3(0.80, 0.88, 1.0), 0.85);

    col *= p_amount;
    col = nbAces(col * 1.18);
    col = pow(sat(col), vec3(0.95));

    float alpha = sat(length(col) * 1.85);
    if (uLive > 0.5) {
        fragColor = vec4(col, 1.0);
        return;
    }
    fragColor = vec4(col, alpha);
}