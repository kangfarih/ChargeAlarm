// uTex0 = cracks.
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, aspect = iResolution.xy / iResolution.y;
    float t = iTime;
    float k = floor(t / 1.6), since = t - k * 1.6;
    float ang = hash(vec2(k, 3)) * 6.2831;
    vec2 from = 0.5 + vec2(cos(ang), sin(ang)) * 0.6;
    float hit = exp(-since * 3.0);
    float dir = sat(1.0 - length((uv - from) * aspect) / 1.2);
    float heart = pow(max(0.0, 0.5 - 0.5 * cos(t * 6.2831 * 1.1)), 3.0);
    float e = edge(uv) + (fbm(uv * 5.0) - 0.5) * 0.3;
    float vig = smoothstep(0.5, 1.05, e);
    vec3 blood = mix(vec3(0.35, 0, 0), vec3(0.85, 0.02, 0.02), vig);
    float a = vig * (0.55 + 0.25 * heart) + dir * dir * hit * 0.7;
    float c = 1.0 - texture(uTex0, uv * aspect * 0.9).r;
    float crackMask = (1.0 - smoothstep(0.3, 0.75, length((uv - vec2(0.12, 0.85)) * aspect)))
                    + (1.0 - smoothstep(0.2, 0.6, length((uv - vec2(0.9, 0.12)) * aspect)));
    float crack = smoothstep(0.25, 0.7, c) * sat(crackMask) * sat(iTime);
    vec3 col = mix(blood, vec3(1), crack * 0.8);
    float alpha = max(a, crack * 0.85) * uStrength;
    if (uLive > 0.5) {
        float daze = hit * 0.7 + vig * 0.4;
        vec2 off = vec2(0.008, 0.003) * daze;
        vec3 base = mix(blurScr(uv, 10.0 * daze), scr(uv + off), 0.4 * hit);
        fragColor = vec4(mix(base, col, sat(alpha)), max(daze, sat(alpha))); return;
    }
    fragColor = vec4(col, alpha);
}
