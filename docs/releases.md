# Releases and checks

GitHub only runs the releases below. Pull requests and merges are not checked there, so run the checks on your computer
before merging.

| App | Ships by | Ships with |
|---|---|---|
| Android | pushing a tag `android-vX.Y.Z` | `android-release.yml`: signed bundle to Google Play's internal track ([play-store.md](play-store.md)) |
| Mac | pushing a tag `vX.Y.Z` | `mac-release.yml`: `ChargeAlarm.dmg` (and its `.sig` when the key is set) on a draft GitHub release |
| Studio site | merging to `main` with changes to `web/` or what it uses | `studio-deploy.yml`: Vercel production |

The Mac tags stay plain `vX.Y.Z`: the updater in apps already installed only accepts those, and reads the latest
published release, so keep Android and other platforms off GitHub releases or mark theirs as not latest.

## Checks on your computer

Run the ones for what you changed, from the top of the repository.

| Changed | Run |
|---|---|
| `android/` | `./android/gradlew -p android assembleDebug lintDebug` (needs `JAVA_HOME`; Android Studio has a Java in `Contents/jbr/Contents/Home`) |
| `macos/` | `bash macos/build.sh` |
| `web/` | `npx --prefix web tsc -p web` and `node web/build.mjs` |
| `effects/`, `tools/effects/` | `node tools/effects/check.mjs` |
| `web/`, `effects/` or `tools/effects/` | `node --test tools/effects/*.test.mjs web/lib/*.test.mjs` |

`shared/textures/` is used by all of them.

## Mac

1. Set `CFBundleShortVersionString` (and raise `CFBundleVersion`) in `macos/Info.plist`, merge, then
   `git tag v1.9.0 && git push origin v1.9.0`. The workflow stops if the tag and `Info.plist` differ.
2. Open the draft release, write the notes and publish. Installed apps find it within a day.

The update key is optional. Without it the DMG goes out with no `.sig`: installed apps still say that a new
version is out, but can't install it by themselves, so people download it from the release page. To turn
self-updating back on, give GitHub the key from the login Keychain of the Mac that made it. This never shows the key:

```bash
swift macos/sign.swift export | gh secret set MAC_UPDATE_SIGNING_KEY
```

The workflow checks that the key matches `publicKey` in `Updater.swift` before building. The app is still ad-hoc
signed and not notarized, as before.

## Studio site

Repository secrets and variables (Settings > Secrets and variables > Actions), used by `studio-deploy.yml`:

| Name | Kind | What |
|---|---|---|
| `VERCEL_TOKEN` | secret | a token from vercel.com/account/tokens, scoped to the team that has `battery-alarm-studio-effects` |
| `DATABASE_URL` | secret, optional | the production database address, for when `web/schema.sql` changes |
| `ADMIN_GITHUB_ID` | variable, optional | the admin's GitHub number, as on Vercel |
| `ADMIN_GITHUB_NAME` | variable, optional | the admin's GitHub name, for `node web/import.mjs` |

When a merge changes `web/schema.sql`, the workflow runs `node web/import.mjs` before deploying, which only adds
what is missing. Without the three optional settings it stops instead and deploys nothing: run the import on your
computer, then Actions > Studio deploy > Run workflow with the database box unticked.

The Vercel project stays disconnected from GitHub. The site's own settings (database, keys, GitHub sign-in) stay on
Vercel, as listed in [web/README.md](../web/README.md). The deploy waits in the `studio-production` environment, where
you can add yourself as a required reviewer to approve each one.

## Android

Unchanged: see [play-store.md](play-store.md).
