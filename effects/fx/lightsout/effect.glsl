// A torch beam in the dark; on a phone the spot wanders by itself.
vec4 lightsout() {
    vec2 uv = vUv, aspect = uSize / uSize.y;
    float dark = 0.93 * sat(0.35 + uTime / 6.0);
    vec2 c = uCursor / uSize;
    float d = length((uv - c) * aspect);
    float flick = 0.97 + 0.03 * vnoise(vec2(uTime * 14.0, 4.0));
    float beam = smoothstep(0.1 * flick, 0.27, d);
    float grain = hash(uv * uSize + fract(uTime * 7.1) * 50.0) * 0.05;
    return paint(vec3(0.0, 0.0, 0.02), beam * dark + grain * beam);
}
