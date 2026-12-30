# Battery Alarm Effects Studio, the website

https://battery-alarm-effects-studio.vercel.app: anyone can discover effects, people who sign in with GitHub or continue
as a guest can make and submit them, and the admin approves and publishes. The Android app downloads what is published.

- `index.html` and `src/` the pages: one app built with Vite, React, React Router and TanStack Query. `src/lib/player.js`
  is the WebGL2 player, shared with the Effect Studio in `tools/effect-studio`.
- `static/` files copied as they are. `lib/` the server, `api/index.mjs` the one Vercel Function, `schema.sql` the tables (Postgres).
- `lib/routes.mjs` lists every address and who may use it. The role is required for each one.
- The shader code is shared with the apps: `shared` links to `tools/effects`.
- The database is the main copy of every effect, the ones built into the apps too (table `builtins`). The server
  answers `/library.json` (the shared shader code and the built-in effects) from it, and falls back to the copy in the
  repo until `import.mjs` has filled the table. See [effects/README.md](../effects/README.md) for bringing changes
  into the repo before an app release.

## Run it on your computer

To use the same Neon database as the Vercel production deployment, keep `web/.env.production.local` and run:

```bash
cd web
npm install
npm run dev
```

This is the production database, not a local throwaway database. Changes made in local dev, including effects and account data,
are saved to production.
You start signed out. Continue as guest works, and `http://127.0.0.1:5180/dev/sign-in?as=2` signs you in as someone else,
without GitHub. To be the admin, run this instead:

```bash
npm run dev:admin
```

To add an effect from `effects/fx/` to the local admin's drafts, for example Blackhole:

```bash
npm run dev:import -- blackhole
```

To use a local or throwaway Postgres database instead, Accounts are stand-ins, so GitHub is not needed. Set a throwaway key:

```bash
cd web && npm install && cd ..
export DATABASE_URL=postgres://localhost/studio ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256)"
node web/import.mjs admin
node web/dev.mjs --admin
```

To publish effects that are in `effects/fx/`, name them after the admin: `node web/import.mjs admin blackhole lava` copies
them into the admin's drafts, and leaves a draft that is already there alone.

Leave out `--admin` to start signed out. With it, http://127.0.0.1:5180/dev/sign-in?as=1 is the admin again after you
signed in as another number. Continue as guest works locally too. Changes to `src/` show at once. `node web/build.mjs && node web/dev.mjs --built` serves the packed site with
its real security headers, the way Vercel does. `npx tsc -p web` checks the types.

## How the pages load

- `index.html` shows a loading screen before any script runs, and a reload link if the app has not started after 8 seconds.
- Every call to the server gives up after 15 seconds (`src/lib/api.ts`), and the database after 10 seconds to connect and
  20 to answer (`lib/db.mjs`), so a sleeping database shows an error with Try again instead of a page that waits.
- After a deploy, an open tab may ask for code files of the old build, which are gone. `src/lib/fresh.ts` then reloads
  once to get the new build. Files in `assets/` keep for a year, because their names change with their content;
  `index.html` is checked every time.

## What Vercel keeps in its cache

Most visits are answered from Vercel's cache and never wake the database. The rules are in `lib/http.mjs`:

- **What Discover lists** (`LISTED`): after a minute the next visitor still gets the old answer, for up to a day, while a
  fresh one is fetched behind it. `/library.json` (`LIBRARY`) does the same after an hour.
- **The pictures of published versions** (`picture`): kept until their effect is unpublished, and checked once a day.
- **The signed list, the code the apps download and the rest** (`CACHED`): an hour, and never shown old after that.
- Publishing, unpublishing and changing categories empty all of it at once, except the pictures of other effects.
- The app's own pictures and textures (`/app/`, `/textures/`) are files, kept by the browser for a day (`vercel.json`).

## The Admin pages

Only the admin can open them. `src/pages/Admin.tsx` reads the address, and each list has a file in `src/pages/admin/`.

- `/admin` is what waits: effects, then reports. One of them is `/admin/review/<number>` or `/admin/reports/<number>`.
- `/admin/library/published`, `/admin/library/drafts` and `/admin/library/categories` are the library, and
  `/admin/people` is who is blocked. An open one adds its id, for a draft `/<person>/<id>`, for a category its name.
- `/edit` after a waiting effect or a draft opens its code. Old links with `?tab=` still go to the right page.
- An effect that waits, a draft or a reported effect plays only after a press on Play, because a bad one can freeze the
  browser. Approving sends what the admin saw along, and the server refuses (409, `changed`) when it is no longer that.

## Making an effect

- `/studio` is the list of someone's effects, `/studio/<id>` the editor of one, and `/start` picks what a new one starts
  from (`/start?from=<id>` is a remix, and goes straight to its name).
- The editor saves by itself, two seconds after the last change (`src/lib/autosave.ts`). `PUT /api/drafts/<id>` with
  `keep: false` saves without adding to History; `POST /api/drafts/<id>/keep` puts the text of now in History. The editor
  does that every 10 minutes of work, before an old version is opened, and for Save version. Submitting does it too.
- The History tab lists the published versions (`GET /api/drafts/<id>/versions`) and the saves (`.../history`). Opening
  one puts it in the editor; publishing it gives it a new number, because the apps only take a higher one. Authors see
  their own versions, the admin everyone's, and also the one that came with the app.
- A draft may be unfinished: code that does not compile yet is saved, and only submitting and publishing are strict.
- While an effect waits for review its draft is locked: a save answers 409 with the code `waiting`. Withdrawing opens it
  again. A save over a newer text answers 409 with the code `changed`.

## Guests

`POST /api/auth/guest` starts an account without GitHub: a negative number, a name like `guest-a1b2c3`, a cookie for 180
days. One connection may start 3 a day (kept as a scrambled address for a day). A guest may have 10 drafts and 2 waiting
for review, and all guests together 30 waiting. When a guest signs in with GitHub in the same browser, their effects move
to the GitHub account, unless the guest was blocked. Everything else, terms and review included, is the same as for
GitHub accounts.

## Default effects

The table `defaults` holds the effects every phone gets by itself, in order; the page is Admin > Library > Defaults. The
signed list names them in `defaults`, which older apps ignore. `web/import.mjs` fills the table once with the built-in
effects, and the live list has no `defaults` until the next change that signs it: publishing, sorting, or a change on
that page. Without them the app downloads nothing by itself.

## Searching

`GET /api/effects?q=&category=&sort=popular|newest|name&limit=24&offset=0` lists the app's own effects and the published
ones together, searched and sorted by the database, and answers `{ items, total, next }`. `GET /api/effects/<id>` is one.
The list is the same for everyone, so which effects are yours is a separate answer: `GET /api/mine`, their ids.
A debug build of the app uses it with `-PcatalogUrl=http://10.0.2.2:5180` (the emulator's address for your computer).
The app refuses a list signed with a throwaway key, unless you temporarily put its public key in `Catalog.kt`.

## Put it online

A merge to `main` that touches the site deploys it to production with `.github/workflows/studio-deploy.yml`
([docs/releases.md](../docs/releases.md)). By hand, it goes like this.

Effects declare their controls at the top of their code (see [effects/README.md](../effects/README.md)). Drafts made before
that keep their sliders in the manifest, and the Studio moves them into the code when such a draft is opened.
`node web/migrate-controls.mjs` does the same for every draft and waiting submission in the database at once: on its
own it only lists what it would change, and with `--write` it changes it. Published versions keep their code.

The Studio keeps the newest 30 earlier saves of each draft in `draft_history` (History in the editor). Until that
table is in the database, saving works as before and History stays empty.

When `schema.sql` changed, update the database first, with the production `DATABASE_URL`: `node web/import.mjs <admin's
GitHub name>`. It only adds what is missing. The server of this version needs the `guest` and `published_at` columns.

```bash
node web/build.mjs
cd web/dist && vercel deploy --prod
```

The first time, `vercel link` in `web/dist` picks the project `battery-alarm-studio-effects`. Keep that project
disconnected from GitHub, or a push would deploy the whole repository over the site; the workflow uploads `web/dist` only.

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
