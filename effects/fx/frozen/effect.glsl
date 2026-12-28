// Frozen: looking through a thick, uneven sheet of ice. uTex0 = frost, uTex1 = ice normals.
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, asp = iResolution.xy / iResolution.y, p = uv * asp;
    float t = iTime;
    float amount = smoothstep(0.0, 4.0, t);

    vec2 c = (uv - 0.5) * vec2(1.0, 1.15);
    float rimD = length(c) * 1.55 + (fbm(p * 2.5) - 0.5) * 0.35 + (fbm(p * 9.0) - 0.5) * 0.1;
    float rim = smoothstep(0.45 + 0.35 * (1.0 - amount), 0.98, rimD);
    float crystals = dot(texture(uTex0, p * 0.7).rgb, vec3(0.3, 0.59, 0.11));
    rim = sat(rim * (0.8 + 0.4 * crystals));

    vec2 sp = vec2(p.x * 1.2 + p.y * 0.5, p.y * 0.35 - p.x * 0.15);
    vec3 nA = texture(uTex1, sp * 1.8).xyz * 2.0 - 1.0;
    vec2 streak = vec2(fbm(vec2(p.x * 2.0, p.y * 14.0)), fbm(vec2(p.x * 2.0 + 7.0, p.y * 14.0 + 3.0))) - 0.5;
    vec2 bend = (nA.xy * 0.010 + streak * 0.018) * amount * (0.6 + 0.6 * rim);

    vec3 tint = vec3(0.55, 0.80, 0.88);
    vec3 snow = vec3(0.86, 0.94, 0.97);
    float specks = step(0.997, hash(floor(uv * iResolution.xy / 2.0))) * amount;

    if (uLive > 0.5) {
        vec3 base = blurScr(uv + bend, 2.0 + 6.0 * rim);
        float lum = dot(base, vec3(0.3, 0.59, 0.11));
        vec3 iced = mix(base, lum * tint * 1.25 + tint * 0.18, 0.75);
        iced = mix(base, iced, amount);
        vec3 col = mix(iced, snow, rim * 0.92) + specks * 0.3;
        fragColor = vec4(sat(col), max(amount, rim)); return;
    }
    float a = amount * 0.45 + rim * 0.9 + specks * 0.4;
    fragColor = vec4(mix(tint, snow, sat(rim)), a * uStrength / 0.72);
}
