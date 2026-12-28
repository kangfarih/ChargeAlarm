// A torch beam in the dark; on a phone the spot wanders by itself.
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, aspect = iResolution.xy / iResolution.y;
    float dark = 0.93 * sat(0.35 + iTime / 6.0);
    vec2 c = uCursor / iResolution.xy;
    float d = length((uv - c) * aspect);
    float flick = 0.97 + 0.03 * vnoise(vec2(iTime * 14.0, 4.0));
    float beam = smoothstep(0.1 * flick, 0.27, d);
    float grain = hash(uv * iResolution.xy + fract(iTime * 7.1) * 50.0) * 0.05;
    fragColor = vec4(vec3(0.0, 0.0, 0.02), beam * dark + grain * beam);
}
