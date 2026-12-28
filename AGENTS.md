# Notes for agents

ChargeAlarm is an Android and Mac battery alarm. Its screen effects are GLSL shaders, edited in the Effects Studio
(`web/`) and kept in its database, with a copy in `effects/`.

- **Writing or changing an effect's shader:** follow [docs/shader-format.md](docs/shader-format.md) (also online as plain
  text at https://battery-alarm-effects-studio.vercel.app/guide.md). It covers the
  entry function (named after the effect's id), the inputs, how to declare controls so they show on the Controls tab,
  the helpers and the limits. Check your code against its checklist.
- **How effects are built and published:** [effects/README.md](effects/README.md).
- **The Studio site and its database:** [web/README.md](web/README.md).
- **Releases:** [docs/releases.md](docs/releases.md). Releases and merges are the owner's to do.

Never edit the generated files (`android/app/src/main/assets/effects.glsl`, `ScreenEffects.kt`,
`macos/Sources/GeneratedEffects.swift`); run `node tools/effects/build.mjs` instead.
