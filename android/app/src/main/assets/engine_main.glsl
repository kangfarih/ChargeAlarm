void main() {
    vec4 fx = EFFECT() * uAmount;
#ifdef FX_ONLY
    fragColor = fx;   // the web renderer asks for the effect alone, as the Mac app draws it
#else
    // With a backdrop, this view is the whole picture: put the effect over it.
    // Over other apps, dim them first so the effect also shows on white screens.
    vec4 under = uLive > 0.5 ? vec4(scr(vUv), 1.0) : vec4(0.0, 0.0, 0.0, 0.75 * uFade);
    fragColor = fx + under * (1.0 - fx.a);
#endif
}
