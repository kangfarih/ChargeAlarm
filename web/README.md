# Battery Alarm Effects Studio, the website

https://battery-alarm-effects-studio.vercel.app: anyone can discover effects, people who sign in with GitHub can make
and submit them, and the admin approves and publishes. The Android app downloads what is published.

- `public/` pages, `lib/` the server, `api/index.mjs` the one Vercel Function, `schema.sql` the tables (Postgres).
- `lib/routes.mjs` lists every address and who may use it. The role is required for each one.
- The shader code is shared with the apps: `shared` links to `tools/effects`.

## Run it on your computer

Needs a local Postgres database. Accounts are stand-ins, so GitHub is not needed. Use a throwaway key, not the real one.

```bash
cd web && npm install && cd ..
export DATABASE_URL=postgres://localhost/studio ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256)"
node web/import.mjs admin
node web/dev.mjs
```

To publish effects that are in `effects/fx/`, name them after the admin: `node web/import.mjs admin blackhole lava` copies
them into the admin's drafts, and leaves a draft that is already there alone.

Open http://127.0.0.1:5180/dev/sign-in?as=1 for the admin; any other number is another person.
A debug build of the app uses it with `-PcatalogUrl=http://10.0.2.2:5180` (the emulator's address for your computer).
The app refuses a list signed with a throwaway key, unless you temporarily put its public key in `Catalog.kt`.

## Put it online

```bash
node web/build.mjs
cd web/dist && vercel deploy --prod
```

The first time, `vercel link` in `web/dist` picks the project `battery-alarm-studio-effects`. Keep that project
disconnected from GitHub, or a push would deploy the whole repository over the site.

Settings of the Vercel project, for Production only, marked sensitive:

| Name | What |
|---|---|
| `DATABASE_URL` | set by the Neon database when it is connected to the project |
| `EFFECTS_SIGNING_KEY` | the contents of `~/.config/chargealarm/effects-signing.pem` |
| `PLAY_INTEGRITY_KEY` | only for likes: a Google service account key, see [docs/likes.md](../docs/likes.md) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | from the GitHub OAuth app; its callback is `<site>/api/auth/callback` |
| `SESSION_SECRET` | at least 32 random characters, from `openssl rand -base64 48` |
| `ADMIN_GITHUB_ID` | the admin's GitHub number, from `gh api user -q .id` |

A changed setting works from the next deploy.

The site used to be at `battery-alarm-studio-effects.vercel.app`. App versions 0.1.18 to 0.1.20 still download from there, so
keep that address on the project. `vercel.json` sends its pages to the new address, but not the downloads.

## When something leaks

- `SESSION_SECRET`: change it and deploy. Everyone has to sign in again.
- `GITHUB_CLIENT_SECRET`: make a new one in the GitHub OAuth app, change it here, deploy, delete the old one.
- `EFFECTS_SIGNING_KEY`: whoever has it still needs the site or the network to reach phones. Remove it from Vercel to stop
  publishing, make a new key, put its public key in `Catalog.kt`, and release the app. Older apps keep their effects but
  refuse the new list.
