
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uTime, uStrength, uFade, uKind, uPercent, uLive;
uniform float uAmount;   // the intensity the user picked in the app, 1 = full
uniform vec2 uCursor;
uniform sampler2D uTex0, uTex1, uScreen;

in vec2 vUv;          // top-left origin
out vec4 fragColor;

// Helpers every effect may use. Pure functions only: nothing here may read a uniform.
// Written in the common subset of GLSL ES 3.00 and Metal; tools/effects translates this file to Metal.

float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sat(vec3 x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x * x; }

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
vec2 hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
}
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; }
    return s;
}
// Distance to nearest and second-nearest cell point.
vec2 voronoi(vec2 p) {
    vec2 n = floor(p), f = fract(p); float a = 8.0, b = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(i, j), r = g + hash2(n + g) - f; float d = dot(r, r);
        if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
    }
    return vec2(sqrt(a), sqrt(b));
}

// 0 in the middle of the screen, 1 at the edges (screen-shaped oval).
float edge(vec2 uv) { vec2 d = (uv - 0.5) * 2.0; return length(d * vec2(1.0, 0.9)) / 1.27; }

// Distance from point p to the segment a-b.
float segDist(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * sat(dot(pa, ba) / dot(ba, ba)));
}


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

