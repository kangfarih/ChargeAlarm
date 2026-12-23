// Helpers that read the uniforms. GLSL version (Android and the web editor).
// The Mac version is effects/lib/platform.metal: keep the two in step.

// Painted-on result (premultiplied alpha).
vec4 paint(vec3 c, float a) { a = sat(a) * uFade; return vec4(c * a, a); }

vec3 scr(vec2 uv) { return texture(uScreen, uv).rgb; }
vec3 blurScr(vec2 uv, float r) {
    vec3 c = vec3(0);
    for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996, d = sqrt((float(i) + 0.5) / 12.0) * r;
        c += texture(uScreen, uv + vec2(cos(a), sin(a)) * d / uSize).rgb;
    }
    return c / 12.0;
}
// Shows a changed copy of the picture where `cover` > 0, transparent elsewhere.
vec4 liveOut(vec3 c, float cover) { float a = sat(cover) * uFade; return vec4(c * a, a); }
