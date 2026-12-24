# Online Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the Studio online with accounts: visitors discover, signed-in people submit, the admin approves and publishes, the Android app installs.

**Architecture:** A framework-free site in `web/`: static pages plus one Vercel Function (`fetch(request)`) over Postgres. `web/build.mjs` packs it with the shared effect code into `web/dist/`, which is what gets deployed. The site keeps serving the app's current download paths.

**Tech Stack:** Node 24+ ES modules, `pg` (only dependency), Postgres (Neon online, Postgres 16 locally), WebGL2, vanilla JS.

**Spec:** `docs/superpowers/specs/2026-12-24-online-studio-design.md`

## Global Constraints
- Never create test files (owner's rule). Each task is checked with the listed commands; throwaway scripts live in the scratchpad.
- Android 0.1.18 must keep working: same address, same paths, `schema` 1, `engine` 1, IDs `[a-z][a-z0-9]*`, files under 1 MB, `seq` never goes down, same signing key.
- Work on branch `online-studio`. Local commits only. Push, deploy, database creation and secrets each need the owner.
- Secrets come from the environment only: `DATABASE_URL`, `EFFECTS_SIGNING_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`, `ADMIN_GITHUB_ID`. Never print them. Local runs use a throwaway key.
- Text from people reaches a page through `textContent` or `value`, never `innerHTML`.
- Changing calls: JSON only, Origin must equal the site, signed in, not blocked.

## Review Focus
- A title or note containing HTML must show as text in the editor, in Discover and in the admin's queue.
- Someone signed in who calls an admin or another person's draft address directly must be refused.
- A submission edited or withdrawn while the admin has it open must not be approved.
- Two approvals at the same moment must both end up in the list, with different `seq`.
- A shader that fails, or loses the WebGL context, must show a message and leave the queue usable.

## Files
| File | Job |
|---|---|
| `tools/effects/rules.mjs` | manifest rules, no file access; used by `load.mjs`, the server and the editor |
| `web/lib/publishing.mjs` | version choice, list building, signing; no database |
| `web/lib/db.mjs`, `web/schema.sql` | connection, transactions, tables |
| `web/lib/auth.mjs` | GitHub sign-in, session cookie, roles |
| `web/lib/routes.mjs` | every address and its permission |
| `web/api/index.mjs` | the function: `export default { fetch }` |
| `web/dev.mjs` | runs the same handler and pages on this Mac |
| `web/build.mjs` | makes `web/dist/`; keeps `web/dist/.vercel` |
| `web/import.mjs` | moves `catalog/site/` and the sources into the database, once |
| `web/public/player.js` | the WebGL2 renderer, taken out of `tools/effect-studio/app.js` |
| `web/public/{index,studio,admin,terms,privacy}.html` + `.js`, `site.css` | the pages |

---

### Task 1: Shared rules and publishing code
**Files:** Create `tools/effects/rules.mjs`, `web/lib/publishing.mjs`, `web/package.json`. Modify `tools/effects/load.mjs`.

**Produces:**
- `checkManifest(manifest, glsl, textureFiles: string[]) -> void`, throws `Error` with a readable message. All single-effect rules now in `load.mjs`'s `validate`.
- `checkOnline(manifest, glsl) -> void`: GLSL at most 50 KB, title 1 to 40 characters, category one of `Magic, Weather, Alert, Retro, Other`, at most 8 params.
- `idFromTitle(title) -> string`
- `nextVersion({ published, retired, builtIn }: numbers or undefined) -> number`: one more than the highest given, or 1.
- `entryFor(manifest, glsl, picture: Buffer, version) -> { entry, code }`: same fields and order as today's `catalog.json`.
- `signList({ seq, entries, retired }, pem) -> { text, signature }`: same format as `writeCatalog` today.

- [ ] Move the rules; `load.mjs` keeps the checks across effects (duplicates, texture files on disk).
- [ ] Write `publishing.mjs`.
- [ ] Check: `node tools/effects/build.mjs --check` reports nothing out of date; `node tools/effects/check.mjs` has no FAIL.
- [ ] Check: `entryFor` on `effects/fx/aurora` with `catalog/site/thumb/aurora-1.jpg` and version 1 equals Aurora's entry in `catalog/site/catalog.json`.
- [ ] Commit.

### Task 2: Database, sign-in and roles
**Files:** Create `web/schema.sql`, `web/lib/{db,auth,routes}.mjs`, `web/api/index.mjs`, `web/dev.mjs`.

Tables:
- `people(github_id bigint primary key, username text, blocked bool default false, terms_at timestamptz)`
- `drafts(id text primary key, owner bigint, manifest jsonb, glsl text, updated_at timestamptz)`
- `submissions(number bigserial primary key, id text, owner bigint, manifest jsonb, glsl text, status text check (status in ('submitted','published','rejected','withdrawn')), note text, created_at timestamptz)`, with one `submitted` row at most per `id`
- `versions(id text, version int, entry jsonb, code text, picture bytea, listed bool, owner bigint, primary key (id, version))`
- `list(one bool primary key default true check (one), seq int, text text, signature text, retired jsonb)`
- `reports(number bigserial primary key, id text, reporter bigint, reason text, open bool default true, created_at timestamptz)`

**Produces:**
- `tx(work: (client) => Promise<T>) -> Promise<T>`
- `currentPerson(request) -> { githubId, username, blocked, admin } | null`. Blocked is read from the database on every call; `admin` is `githubId === ADMIN_GITHUB_ID`.
- `route(method, pattern, role: 'anyone' | 'person' | 'admin', handler)`. The role has no default, so forgetting it is an error at startup.
- `GET /api/me`, `GET /api/auth/start`, `GET /api/auth/callback`, `POST /api/auth/signout`

- [ ] Write the schema (safe to run twice), `tx`, and the router with the role, Origin and JSON checks in one place.
- [ ] Sign-in: `state` in a 10-minute cookie; session cookie `v1.<payload>.<HMAC-SHA256>` compared with `timingSafeEqual`, 7 days, HttpOnly, Secure, SameSite=Lax. The GitHub token is used once for the profile and thrown away.
- [ ] `dev.mjs` starts on `http://127.0.0.1:5180`. Only there, `GET /dev/sign-in?as=<number>` makes a session for a stand-in account. That code is in `dev.mjs`, which is not packed for deployment.
- [ ] Check with curl against a throwaway Postgres cluster in the scratchpad: no cookie gives 401; a stand-in person on an admin address 403; the stand-in admin 200; a changed cookie 401; a wrong Origin 403; a wrong `state` is refused.
- [ ] Commit.

### Task 3: Discover page and the app's downloads
**Files:** Create `web/build.mjs`, `web/import.mjs`, `web/vercel.json`, `web/public/{index.html,discover.js,player.js,site.css}`. Modify `web/lib/routes.mjs`, `tools/effect-studio/app.js`, `tools/effects/serve.mjs`.

**Produces:**
- `createPlayer(canvas, { common, platform }) -> { load(manifest, glsl) -> { ok, errors }, play(), pause(), setTime(s), setParam(name, v), picture() -> Promise<Blob>, destroy() }`, used by both Studios and Discover.
- `GET /catalog.json`, `/catalog.sig` (cache 60 s), `/fx/<id>-<version>.glsl`, `/thumb/<id>-<version>.jpg` (cache one year, unchangeable), `GET /api/effects/<id>/source` (published only).

- [ ] Take the renderer out of `app.js`; the local Studio uses it from the same file. `picture()` draws 360 by 780 in alarm-screen mode at 4 s over a graphite backdrop, as JPEG.
- [ ] Discover: category filter, cards, and a detail view that plays the effect. Without WebGL2 it shows the picture. Keep the Play button and the app link of today's gallery.
- [ ] `import.mjs` copies `catalog.json` and `catalog.sig` byte for byte, plus files and sources, owned by the admin. It refuses to run when a list already exists.
- [ ] All pages send a Content-Security-Policy allowing scripts, styles, images and calls from the site only.
- [ ] Check: after import, `cmp` of all ten downloads against `catalog/site/`; the signature verifies with the app's public key; `check.mjs` still has no FAIL.
- [ ] Check on the emulator with `-PcatalogUrl=http://10.0.2.2:5180`: the four effects list, download and play.
- [ ] Commit.

### Task 4: Online editor and admin publishing
**Files:** Create `web/public/{studio.html,studio.js}`. Modify `web/lib/routes.mjs`.

**Produces:**
- `GET /api/drafts`, `PUT /api/drafts/<id>`, `DELETE /api/drafts/<id>` (own only), `GET /api/starters` (built-in sources, read-only)
- `publishInto(client, { id, manifest, glsl, picture, owner }) -> { version, seq }`: locks the `list` row with `FOR UPDATE`, then writes the version and the newly signed list.
- `POST /api/admin/publish` for the admin's own draft, `POST /api/admin/unpublish { id }`

- [ ] Editor: today's code, parameter and preview panels, built with `textContent`/`value`; "My effects" with status; "Start from" copies a starter to a new ID.
- [ ] New effects get their ID from the title; a taken or built-in ID is refused with a clear message. Only the admin may use a built-in ID.
- [ ] At most 50 drafts a person. A save based on an older `updated_at` is refused, so two open tabs cannot overwrite each other.
- [ ] The picture is accepted only if it is a JPEG of 360 by 780 under 1 MB.
- [ ] Check in the browser as stand-in admin: create, break the shader (line number shows), fix, publish, see it in Discover and on the emulator, unpublish, publish again with a higher version.
- [ ] Check with curl: two publishes at once give two different `seq` and both are listed; another person's draft address gives 404.
- [ ] Commit.

### Task 5: Submissions and the review page
**Files:** Create `web/public/{admin.html,admin.js}`. Modify `web/lib/routes.mjs`, `web/public/studio.js`.

**Produces:**
- `POST /api/submissions { id }` copies the draft; `POST /api/submissions/<number>/withdraw`
- `GET /api/admin/submissions`, `POST /api/admin/submissions/<number>/approve { picture }`, `.../reject { note }`

- [ ] At most 5 waiting submissions a person; one waiting per effect.
- [ ] Queue shows title, author, code, and what changed from the published version. The shader runs only after Play.
- [ ] Approve needs a successful compile in the admin's browser, then calls `publishInto` in the same transaction that moves the row out of `submitted`. If it is no longer `submitted`: 409 and the queue reloads.
- [ ] The submitter sees the status and the note, and can edit and submit again.
- [ ] Check in the browser with two stand-in people and the admin: submit, withdraw, reject with a note, submit again, approve, install on the emulator, ring. A title of `<img src=x onerror=alert(1)>` shows as text everywhere.
- [ ] Commit.

### Task 6: Terms, reports, blocking, deleting an account
**Files:** Create `web/public/{terms.html,privacy.html}`. Modify `web/lib/routes.mjs`, `web/public/{discover,studio,admin}.js`, `docs/privacy-policy.md`.

**Produces:** `POST /api/terms`, `POST /api/reports { id, reason }`, `POST /api/admin/reports/<number>/close`, `POST /api/admin/people/<githubId>/block { blocked }`, `DELETE /api/me`

- [ ] The first submission asks to accept the terms; the server refuses one without it.
- [ ] Reports go to the admin page with Unpublish and Block beside them. One open report per person and effect.
- [ ] Deleting an account removes the person, drafts and unpublished submissions. Published effects stay, without an owner; the page says so first.
- [ ] Privacy text: GitHub ID, username, what is stored, the sign-in cookie, how to delete.
- [ ] Check in the browser: each of the above, and that a blocked person is refused at once with an open session.
- [ ] Commit.

### Task 7: One publisher, backup and docs
**Files:** Create `tools/effects/pull.mjs`. Modify `tools/effects/{publish,serve}.mjs`, `tools/effect-studio/{index.html,app.js}`, `effects/README.md`, `README.md`, `.github/workflows/effects.yml`.

- [ ] Remove Publish, Unpublish and Deploy from the local Studio and `publish.mjs`; keep `pubkey`.
- [ ] `pull.mjs` checks the list's signature and hashes, then writes published sources to `effects/fx/<id>` with `bundled: false`. It never touches a built-in effect.
- [ ] README: how to run locally, deploy, set secrets, change the admin, and what to do if the key leaks.
- [ ] Check: `check.mjs` has no FAIL; `pull.mjs` against the local site leaves the four effects unchanged.
- [ ] Commit.

### Task 8: Final review, then go live (each outside step waits for the owner)
- [ ] One fresh reviewer on the whole branch, with Review Focus and the permission table; fix what matters.
- [ ] Owner: create the Neon database in Vercel, create the GitHub sign-in app, enter the secrets.
- [ ] Ask, then run the schema and `import.mjs` against the online database, and deploy.
- [ ] Check live: the ten downloads equal `catalog/site/`; signed out, admin addresses give 401; the owner signs in and sees the admin page; the release-address debug build lists the four effects.
- [ ] If the downloads differ, go back to the previous Vercel deployment, which still has today's files.
- [ ] Remove `catalog/site/` from the repo. Ask before pushing.

One go-live at the end instead of three: until the editor is there, moving the list online would leave nowhere to publish.
