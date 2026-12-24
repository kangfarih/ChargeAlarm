# Effect library: publish from the Studio, browse in the Android app

Status: approved on 2026-12-24. Nothing here is built yet.

The web studio is named **Battery Alarm Studio Effects** (Vercel project `battery-alarm-studio-effects`).
The Android app's name is separate.

## Why
New and improved effects should reach users without a new app release. Later, other people will
submit effects and the owner approves them.

## Goals (stage 1)
- Publish an effect from the Effect Studio on the owner's Mac.
- Android lists published effects, previews them, and uses them for alerts, also offline.
- Updates to a published effect reach phones that have it.

## Not in stage 1
Login, database, submissions, payments, Mac support, new textures.

## Approaches
- **A. Static catalog first (chosen).** Studio stays local and publishes files to Vercel. Proves
  download-and-run on phones before building accounts. Publishing works only from the owner's Mac.
- **B. Vercel app with database first.** Publish from anywhere, but much longer before anything
  shows on a phone.
- **C. GitHub as the database.** Free, but submissions from other people would be awkward.

## Catalog
A static folder on Vercel:

    catalog.json          list of effects
    catalog.sig           signature of catalog.json
    fx/<id>-<version>.glsl
    thumb/<id>-<version>.jpg

Each entry: `id, version, engine, title, category, dimCenter, textures, glsl, glslSha256, thumb,
thumbSha256`.

- The `.glsl` file holds one effect, with parameter defaults already baked in.
- `engine` is the version of the shared shader helpers, which ship inside the app. It starts at 1.
  The app hides entries with a higher engine than it has.
- Textures: only those already in the app.

## Studio
- The generator writes the shared part (uniforms, helpers, main) as its own app asset, so the app can
  put a downloaded effect between its two halves. Each built-in effect's version goes into the app's
  effect list, so the app can tell when a download is newer.
- The check covers every effect, bundled or not.
- `effect.json` gains `version` (default 1) and `bundled` (default true). New effects made in the
  Studio get `bundled: false`, so they are published online and not compiled into the apps.
- **Publish** runs the existing check, renders the thumbnail, raises the version if the code
  changed, signs the catalog and deploys the folder with the Vercel CLI (the owner signs in once).
- **Unpublish** removes the entry.

## Android
- `ScreenEffect` changes from a fixed enum to a list: built-in effects plus downloaded ones. Saved
  settings keep their current values, so nothing resets on update.
- A downloaded effect with a built-in effect's id and a higher version replaces it.
- The catalog is fetched when the Effects tab opens, never while an alarm rings.
- Effects tab: published effects appear in the same grid, marked "New".
- Effect page: opening it downloads the effect and shows it live. "Use this effect" keeps it.
- Downloads are stored in app storage and work offline.
- If an effect fails to compile: the built-in version is used if there is one, otherwise the plain
  colour alarm screen. The alarm itself always rings.
- An unpublished effect stays on phones that already use it.
- Networking uses the platform's HttpURLConnection. No new library.

## Safety
- HTTPS, a SHA-256 per file, and a signed catalog (ECDSA, private key only on the owner's Mac,
  public key inside the app). A broken-into hosting account cannot push code to phones.
- A very heavy shader can freeze a phone's graphics and no check catches all of them. The owner
  tries each effect on a real phone before publishing.

## Play Store and privacy
- Adds the INTERNET permission. Privacy policy must say the app downloads effects from the owner's
  server, and that the host sees the request's IP address. The Data safety form needs a re-check.
- Listing text must drop "no internet access" claims. "No ads" stays true.
- **Open risk:** Play bans downloading executable code and has an exception for some interpreted
  code. It does not mention shaders. Internal testing can start; ask Play policy support before the
  production release. If the answer is no, the fallback is downloading settings for built-in
  effects only.

## Later
- Stage 2: Vercel web app (login, admin allowlist, Postgres, file storage) that serves the same
  catalog. Signing moves to the server then, and needs its own design.
- Stage 3: submissions with review, reporting and user terms.
- Mac: add a Metal source field per entry; the generator already converts effects to Metal.

## Left to the builder
Screen layout details, cache file layout.
