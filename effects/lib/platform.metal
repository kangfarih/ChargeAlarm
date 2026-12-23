// Helpers that read the uniforms. Metal version (Mac).
// The GLSL version is effects/lib/platform.glsl: keep the two in step.

// Painted-on result (premultiplied alpha).
float4 paint(constant U& u, float3 c, float a) { a = sat(a) * u.fade; return float4(c * a, a); }

float3 scr(texture2d<float> s, float2 uv) { return s.sample(clampS, uv).rgb; }
float3 blurScr(texture2d<float> s, float2 size, float2 uv, float r) {
    float3 c = float3(0);
    for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996, d = sqrt((float(i) + 0.5) / 12.0) * r;
        c += s.sample(clampS, uv + float2(cos(a), sin(a)) * d / size).rgb;
    }
    return c / 12.0;
}
// Shows a changed copy of the picture where `cover` > 0, transparent elsewhere.
float4 liveOut(constant U& u, float3 c, float cover) { float a = sat(cover) * u.fade; return float4(c * a, a); }
