# Effect Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish effects from Battery Alarm Studio Effects and browse, preview and use them in the Android app without a new release.

**Architecture:** The Studio writes a signed static catalog that is deployed to Vercel. The app keeps the shared shader code, downloads one effect file at a time and compiles it between the two shared halves.

**Tech Stack:** Node (no new packages), Vercel CLI 69, Kotlin, Jetpack Compose, OpenGL ES 3, HttpURLConnection, java.security.

**Spec:** `docs/superpowers/specs/2026-12-24-effect-library-design.md`

## Global Constraints
- **No test files** (owner's rule). Each task is verified with the existing commands and the emulator.
- Commits are local and on a branch `effect-library`; ask the owner once before the first. Never push, tag, deploy or submit without a yes for that action.
- minSdk 26. No new Android or Node dependency. No ads, no analytics, no accounts.
- `engine` = 1. Signature = ECDSA P-256, SHA-256, DER. Private key: `~/.config/chargealarm/effects-signing.pem`, never in the repo.
- Saved settings keep their current effect values (`DARK_MAGIC`, `WATER`, ...).
- The alarm rings even if an effect cannot load.

## Review Focus
1. First open with no network: the Effects tab shows built-ins and no error dialog.
2. A download cut off or altered: hash or signature fails, nothing is stored.
3. Settings restored after reinstall point to a downloaded effect that is gone: that alert uses its default effect.
4. An effect that compiles on the Mac but not on a phone: built-in version or plain colour, alarm still rings.
5. An older catalog served again, or a download with a built-in's id and a lower version: ignored.

---

### Task 1: Generator splits the shared code from the effects
**Files:** Modify `tools/effects/{load,assemble,build}.mjs`; generated `android/app/src/main/assets/{engine_head,engine_main}.glsl`, `ScreenEffects.kt`.
**Produces:**
- manifest defaults `version: 1`, `bundled: true`; `load()` returns both.
- `effectGlsl(manifest, glsl): string` in `assemble.mjs`: baked parameter constants + `prepareEffect`.
- `engine_head.glsl` (uniforms, common, platform) and `engine_main.glsl`.
- `ScreenEffects.kt`: `val builtInEffects: List<BuiltIn>` with `BuiltIn(key, shader, title, textures, mirrorTextures, dimCenter, category, version)`.

- [ ] Add the defaults; leave `bundled: false` effects out of the Android and Mac output.
- [ ] Add `effectGlsl` and the two engine files. `effects.glsl` stays byte-for-byte as before.
- [ ] Change the Kotlin output to the list above (the app is fixed in Task 4).
- [ ] Verify: `node tools/effects/build.mjs && git diff --stat` shows `effects.glsl` unchanged; `node tools/effects/check.mjs` prints no `FAIL`.
- [ ] Commit.

### Task 2: Publisher
**Files:** Create `tools/effects/publish.mjs`; modify `tools/effects/thumbs.mjs`; create `catalog/published.json`.
**Consumes:** `load()`, `effectGlsl`.
**Produces:**
- `publish(id)`, `unpublish(id)`, `writeCatalog(outDir = 'catalog/site')`.
- `renderThumbs(ids, outDir)` exported by `thumbs.mjs`.
- `catalog.json`: `{"schema":1,"seq":n,"effects":[{id,version,engine,title,category,dimCenter,textures:[{file,wrap}],glsl,glslSha256,thumb,thumbSha256}]}`; `catalog.sig` = base64 signature of those exact bytes.
- `published.json`: `{"seq":n,"effects":{"<id>":{"version":n,"sha256":"..."}}}`.

- [ ] `version` goes up only when the effect file's hash differs from `published.json`; `seq` goes up on every write.
- [ ] `node tools/effects/publish.mjs keygen` creates the key (mode 600, never overwrites) and prints the public key as base64 X.509.
- [ ] Publishing runs `check.mjs --metal-only` first and stops on failure.
- [ ] Verify: publish `water`, then `openssl dgst -sha256 -verify <pub.pem> -signature <decoded sig> catalog/site/catalog.json` prints `Verified OK`; publishing again keeps `version`. Then unpublish it.
- [ ] Add `catalog/site/` to `.gitignore`. Commit.

### Task 3: Studio
**Files:** Modify `tools/effect-studio/{index.html,app.js}`, `tools/effects/serve.mjs`.
**Consumes:** `publish`, `unpublish`, `writeCatalog`.
**Produces:** `POST /api/publish|unpublish {id}`, `POST /api/deploy {}` (runs `vercel deploy --prod` in `catalog/site`).

- [ ] Title and heading read "Battery Alarm Studio Effects".
- [ ] New effects are saved with `bundled: false`.
- [ ] Buttons Publish, Unpublish, Deploy. Deploy asks for confirmation in the page; each shows the command output.
- [ ] Verify: in the Browser pane create an effect, publish it, and see it in `catalog/site/catalog.json`; `ScreenEffects.kt` unchanged. Remove the trial effect. Do not press Deploy. Commit.

### Task 4: App effect list
**Files:** Create `Effects.kt`; modify `Model.kt`, `Store.kt`, `MonitorService.kt`, `EffectView.kt`, `EffectsScreen.kt` (all under `android/app/src/main/java/com/farih/chargealarm/`).
**Consumes:** `builtInEffects`, engine files.
**Produces:**
- `class ScreenEffect(key, shader, title, textures, mirrorTextures, dimCenter, category, version, source: File?)`, equal by `key` and `version`; companion `WATER`, `DANGER`.
- `object Effects { fun load(context); val all: List<ScreenEffect>; fun find(key: String): ScreenEffect? }`. `key` is the current enum name for built-ins, the catalog id for downloads.
- Downloaded effects live in `filesDir/effects/<id>/{effect.glsl,entry.json,thumb.jpg}`; one with a built-in's id and a higher version replaces it.

- [ ] `Store` calls `Effects.load` and saves/reads `key`; an unknown key falls back to the alert's default effect, and `""` stays "No effect".
- [ ] `EffectView`: if `source` is set compile `#version 300 es`, `#define EFFECT <id>`, head, file, main; on failure compile the built-in with the same shader name if there is one, else draw nothing. New parameter `onFailed: () -> Unit = {}`.
- [ ] Replace every `ScreenEffect.entries` and `.name` use.
- [ ] Verify: `./gradlew -q assembleDebug lintDebug`; install over the previous build on the emulator, saved effects are unchanged and a test alarm shows its effect. Commit.

### Task 5: App download
**Files:** Create `Catalog.kt`; modify `android/app/build.gradle.kts`, `AndroidManifest.xml`, create `src/debug/AndroidManifest.xml`.
**Consumes:** `Effects`, the catalog format.
**Produces:**
- `data class CatalogEntry(...)`; `object Catalog { fun refresh(context): List<CatalogEntry>; fun thumb(context, entry): File?; fun install(context, entry): ScreenEffect? }`, all called off the main thread.
- `refresh` also installs newer versions of effects the phone already has.
- `BuildConfig.CATALOG_URL` (turn on `buildFeatures.buildConfig`); debug builds may override it with `-PcatalogUrl=...`.

- [ ] Add `INTERNET`; allow cleartext in the debug manifest only.
- [ ] `refresh` verifies the signature with the public key from Task 2, rejects a lower `seq`, hides `engine > 1` and unknown textures, and returns the cached list on any error. Limits: 10 s timeout, 1 MB per file.
- [ ] `install` checks both hashes, accepts ids matching `^[a-z][a-z0-9]*$` only, writes to a temporary folder and renames it.
- [ ] Verify: serve `catalog/site` with `python3 -m http.server 8000`, build with `-PcatalogUrl=http://10.0.2.2:8000`; `assembleDebug lintDebug` passes. Behaviour is checked in Task 6. Commit.

### Task 6: Effects tab
**Files:** Modify `EffectsScreen.kt`.
**Consumes:** `Catalog`, `Effects`, `EffectView(onFailed)`.
- [ ] Refresh when the tab opens. Published effects not yet downloaded appear in the grid with their thumbnail and a "New" label, their pictures fetched with `Catalog.thumb`.
- [ ] The page downloads first (spinner; "Could not download. Check your connection." with Retry). "Test" and "Use this effect" are enabled once it is installed.
- [ ] `onFailed` shows "This effect does not run on this phone."
- [ ] Verify on the emulator, one screenshot each: publish a trial effect and see it, use it, ring it in airplane mode; change one byte of the served file and see the error; publish a broken-for-phone effect by editing the served file and its hash, re-signing, and see the fallback; open with the server stopped. Then unpublish the trial effects. Commit.

### Task 7: Text and policy
**Files:** Modify `docs/privacy-policy.md`, `docs/store/listing.md`, `README.md`, `effects/README.md`.
- [ ] State that the app downloads effects from the owner's server and that the host sees the IP address. Remove "no internet access".
- [ ] Document publishing and the key, including that a lost key means a new app release.
- [ ] Verify: `grep -rni "no internet" README.md docs/*.md docs/store` finds nothing. Commit. Do not push: the policy goes public with the push.

### Task 8: First deploy (stop for the owner's yes)
- [ ] Ask, then `vercel deploy --prod` as project `battery-alarm-studio-effects`; the owner signs in if the CLI asks.
- [ ] Put the real address in `CATALOG_URL`; repeat the Task 6 first check against it.
- [ ] Ask before pushing and releasing to internal testing. Production waits for Play support's answer on downloaded shaders.
