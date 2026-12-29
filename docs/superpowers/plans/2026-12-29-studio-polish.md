# Studio Polish and Speed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The first pictures on Discover show within 2 seconds when the list is cached, visits wait for the database less often, and the account menu, filter rows and guide are finished.

**Architecture:** Speed comes mostly from cache rules: lists may be served slightly old while Vercel fetches a fresh copy, and each published picture gets its own cache tag, so publishing one effect no longer clears the pictures of all. The page asks for the list before its code has loaded, and loads the first row of pictures first. The guide stays one file; the page builds the contents list from its headings.

**Tech Stack:** React 19, React Router 7, TanStack Query 5, TypeScript, plain CSS, one Node server function on Vercel, Postgres.

**Spec:** [2026-12-29-studio-revamp-design.md](../specs/2026-12-29-studio-revamp-design.md), "Look and sizes" and Part 5.

## Measured on 29 December 2026

The live site from Singapore; its server runs in the eastern US. Time until the answer starts, database awake:

| Address | Not cached | Cached |
|---|---|---|
| `/api/effects` (the Discover list) | 0.6 to 2.5 s | 0.13 s |
| `/library.json` (needed to play a preview) | 2.3 s | 0.13 s |
| `/api/categories` | 1.0 s | 0.12 s |
| A picture, `/thumb/…` | not timed | 0.13 to 0.26 s |

- The list and categories are kept for only 60 seconds, so on a quiet site almost every visitor waits. With a sleeping database an earlier visit took 7.5 s.
- Every publish, and every category change, clears all pictures.
- The app's own 12 pictures (`/app/*.jpg`) are checked with the server again on every visit: 40 to 70 ms each.
- The page asks for the list only after its code (127 KB packed) has loaded and started.

Already right, so no work: no glow is left around previews (`.screen` has no shadow), and the preview settings with two choices fit at 1280 and 375 px. Effects with 3 or 4 detail levels were not seen; Task 4 checks them.

## Global Constraints

- Website and its server only. No new libraries, database tables or columns.
- The addresses the Android app downloads from, and the signed list, do not change. `catalog.json`, `catalog.sig`, `/fx/` and `/fx2/` keep today's cache rules exactly: **the list and its signature must never be from different moments.**
- An unpublished effect disappears from the lists at once, and its pictures leave Vercel's cache at once.
- **No new test files** (owner's rule). Each task is proven by a walk-through on a throwaway local database.
- **Never run against the production database.** `npm run dev` uses it, so do not use that command.
- The Content-Security-Policy stays as it is, and stays the first entry of `headers` in `web/vercel.json`, where `web/dev.mjs` reads it.
- One main (white) button per screen. Nothing to tap on a phone is under 44 px. Text is at least 14 px, except code and the 12 px labels in the bottom bar.
- "Phone" means under 900 px wide, as in `useWide()`.
- No rule in `docs/shader-format.md` is removed; AI agents read it as plain text.
- Merging and releasing are the owner's.

## Decisions for the owner to check

1. **Discover may be up to a day old for one visitor.** If nobody visited for hours, the next visitor sees the last list at once, while a fresh one is fetched for whoever comes after. In practice this means like counts. Publishing, unpublishing and category changes still show at once.
2. **A picture stays cached until its effect is unpublished.** As a safety net it is also checked once a day. Someone who already saw the picture may keep it in their own browser for up to a day; today that is an hour.
3. **"Delete my account" moves from the bottom of Build to the account menu,** last, in red, below Sign out. Someone whose account is blocked still has the button on their page too. The privacy page will say "Open the account menu and press Delete my account".
4. **The guide's contents list is beside the text on desktop,** where it stays in view because the page is long, and at the top on a phone, folded. It is made from the headings, so it is never out of date. The plain-text version for AI agents has no contents list.
5. **The guide starts with a quick start for people:** start from an existing effect, change a control, watch the preview, submit. The technical "short version" follows.
6. **File names go to one last section of the guide,** "For people working in the repository". The text also stops sending people to the "Review page", which they cannot open; frame rates are in the preview's settings.
7. **Your effects remembers its pictures in your browser,** so they show at once next time instead of being drawn again. Signing out or deleting the account clears them. On this computer drawing was already fast (18 cards within 0.8 s), so this helps mostly on phones and long lists. It is not in the design; I promised it earlier. It is Task 6, and can be left out.
8. **The first visit after each deploy may still be slow.** The first timings after the last deploy were all uncached, which suggests that a deploy empties the cache. The fix would be a server that never sleeps, which may cost money, so it is not in this plan.

## Review Focus

Each line is checked in the task named.

1. An effect is unpublished: its picture address answers 404 right after, and clearing the cache is tried again if it fails (Task 1).
2. A page opened before the deploy meets the new server, and the other way round: a list without `glow` still shows cards (Task 2).
3. Discover opened with a category, search or other order in its address: the list asked for early is not a wasted second request (Task 2).
4. Deleting the account from the menu while Build has unsaved text: one question, no "changes not saved" question after it, and a failure is shown (Task 3).
5. A link to a part of the guide (`/guide#controls`) opens at that part, although the text arrives later (Task 5).

## Files

| File | Change |
|---|---|
| `web/lib/http.mjs`, `web/lib/routes.mjs` | Cache rules; clearing one effect's pictures |
| `web/lib/store.mjs`, `web/src/lib/api.ts` | `glow` in the Discover list |
| `web/vercel.json` | The list asked for early; the app's pictures kept a day |
| `web/src/components/Browse.tsx`, `web/src/pages/Discover.tsx` | First row first, soft colour, `Chips` that fades |
| `web/src/components/AccountMenu.tsx`, `Account.tsx`, `web/src/pages/Studio.tsx`, `Legal.tsx` | Delete my account |
| `docs/shader-format.md`, `web/src/pages/Guide.tsx` | Quick start, contents, file names |
| `web/src/lib/thumbs.ts`, `web/src/lib/kept.ts` (new) | Pictures remembered in the browser |
| `web/src/site.css`, `web/README.md` | Styles; the cache rules in words |

## Setup

- [ ] The branch `studio-polish` starts from `main` at 0f86dea and already exists, with this plan committed.
- [ ] Start the site on a throwaway database, from the repository root:

```bash
createdb studio_polish_tmp
export DATABASE_URL=postgres://localhost/studio_polish_tmp ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(node -p 'crypto.generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({type:"pkcs8",format:"pem"})')"
node web/import.mjs admin blackhole lava
node web/dev.mjs
```

- [ ] `/dev/sign-in?as=1` is the admin, `?as=2` a person; Continue as guest makes a guest. The import publishes four effects and leaves two drafts.

After every task `web/node_modules/.bin/tsc -p web` prints nothing. Look at pages at 1280 × 860 and 375 × 812.

---

### Task 1: Miss the cache less often

**Files:** Modify `web/lib/http.mjs`, `web/lib/routes.mjs`, `web/vercel.json`, `web/README.md`

**Interfaces:**
- Produces: `LISTED` and `picture(id)` (header objects) in `http.mjs`; `emptyCache(id?: string): Promise<void>`.

- [ ] **Step 1:** In `http.mjs`:

| Name | `Vercel-CDN-Cache-Control` | `Cache-Control` | Tags |
|---|---|---|---|
| `LISTED` (moved from `routes.mjs`) | `public, max-age=60, stale-while-revalidate=86400` | `public, max-age=0` | `published` |
| `picture(id)` | `public, max-age=86400, stale-while-revalidate=2592000` | `public, max-age=86400` | `effect-<id>` only |

  `CACHED` and `BRIEFLY` stay as they are.
- [ ] **Step 2:** Use `LISTED` for `/api/effects`, `/api/effects/<id>` and `/api/categories`. Use `picture(id)` for `/thumb/…`. `/library.json` keeps its hour and adds `stale-while-revalidate=86400`. Nothing else changes: `catalog.*`, `/fx`, `/fx2`, `/api/builtins/*.jpg`, `/api/discover` and `/source` keep today's headers.
- [ ] **Step 3:** `emptyCache(id)` deletes `['published']`, or `['published', 'effect-' + id]` when an id is given. It still deletes, and never `invalidateByTag`. If deleting fails it tries once more, then logs as today. `publicly(work, id?)` passes the id on, and only the unpublish route gives one. (`grep "listed = false" web/lib/store.mjs`: the other place is publishing a newer version, whose older pictures may stay.)
- [ ] **Step 4:** In `vercel.json` give `/(app|textures)/(.*)` `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`, and leave those two folders out of the `must-revalidate` rule. They change only when the app's own effects do.
- [ ] **Step 5: Check** with `curl -sD - -o /dev/null` on the local server: each address above has the headers of the table, and `catalog.json`, `catalog.sig` and `/fx/…` have the same ones as on `main`. Unpublish an effect: its `/thumb/` address answers 404 with `no-store`. For the clearing itself, run `emptyCache` in Node with a stand-in for the Vercel call that fails the first time: it is called twice, with both tags.
- [ ] **Step 6:** Say in `web/README.md` what is cached, for how long and what clears it. **Commit** `Studio: lists and pictures stay in the cache longer`

### Task 2: The first pictures sooner

**Files:** Modify `web/lib/store.mjs`, `web/src/lib/api.ts`, `web/src/components/Browse.tsx`, `web/src/pages/Discover.tsx`, `web/vercel.json`, `web/src/site.css`

**Interfaces:**
- Produces: `Listed.glow?: number[]`; `Card` gets `eager?: boolean`.

- [ ] **Step 1:** `search()` returns `glow` for each effect: from the manifest for published ones, and added to `builtInRows` for the app's own. The columns are `json`, so cast both sides of the union to `jsonb`.
- [ ] **Step 2:** `Card` shows its soft colour behind the picture as well, not only when it has none: the same radial gradient as `.blank`, on `.picture`, from `tint`. Discover passes `e.glow`. Without `glow` it looks as today. The picture covers the colour when it arrives; nothing moves and nothing fades.
- [ ] **Step 3:** `eager` gives the picture `loading="eager"` and `fetchPriority="high"`. Discover sets it on the first 5 cards on desktop and the first 4 on a phone. All others stay lazy.
- [ ] **Step 4:** In `vercel.json`, for exactly `/`, add the header `Link: </api/effects?sort=popular&limit=24&offset=0>; rel=preload; as=fetch; crossorigin`, with `missing` conditions for the query names `q`, `category` and `sort`. The address must be letter for letter what `Discover.tsx` asks for, so put a comment there that names `vercel.json`.
- [ ] **Step 5: Check** on the packed site with the network slowed: colours show first, then the first row, and the rows below load only near the screen. `dev.mjs` sends only the first header rule, so check the early request by putting the same `<link>` in the packed `index.html` by hand: the list is requested once, before the code has finished, and the console has no "preloaded but not used" warning. Rebuild afterwards.
- [ ] **Step 6: Commit** `Discover: the first row of pictures comes first`

### Task 3: Delete my account in the account menu

**Files:** Modify `web/src/components/AccountMenu.tsx`, `web/src/components/Account.tsx`, `web/src/pages/Studio.tsx`, `web/src/pages/Legal.tsx`, `web/src/site.css`

**Interfaces:**
- Produces: `useForget(): () => Promise<void>` in `Account.tsx`: asks, deletes, and shows a failure. `Blocked` uses it with a button; `Forget` goes.

- [ ] **Step 1:** Add the menu item **Delete my account** (`.item.bad`) under Sign out or Leave guest account, for everyone signed in, guests and blocked people included. Like Sign out, it closes the menu first and then asks, with today's text.
- [ ] **Step 2:** Remove it from Your effects. In `Legal.tsx`, "Under Build, press Delete my account." becomes "Open the account menu at the top of the page and press Delete my account."
- [ ] **Step 3: Check** at both sizes: the order is name, Guest label, Sign in with GitHub (guests), Guide (phone), Get the app, Terms, Privacy, Sign out, Delete my account. Everything fits a 375 × 600 window or scrolls. Delete as a guest with unsaved text in Build: one question, then Discover, signed out. Stop the server and try again: the message shows and the account stays. Cancel puts the focus back on the account button.
- [ ] **Step 4: Commit** `Account menu: delete my account is there`

### Task 4: Filter rows and preview choices

**Files:** Modify `web/src/components/Browse.tsx` (`Chips`), `web/src/site.css`; `web/src/components/Workbench.tsx` only if Step 3 finds something

- [ ] **Step 1:** From 900 px, `.filters` wraps, with 4 px between lines. The sort menu stays at the end of the first line.
- [ ] **Step 2:** On a phone the row still scrolls, and the last 32 px fade out with a CSS `mask-image` while there is more to the right. At the end of the row there is no fade; on the left it fades once scrolled. `Chips` sets `data-before` and `data-after` from the scroll position and a `ResizeObserver`. The picked filter is scrolled into view when the page opens with one in its address, without moving the page.
- [ ] **Step 3:** Open the preview settings of an effect with `@detail("Low", "Medium", "High", "Ultra high")` at 1280, 375 and 320 px. If a word is cut off or a button is wider than the panel, let `.preview-settings .choice` wrap into two columns.
- [ ] **Step 4: Check** with 14 categories on Discover, the status row of Your effects, Admin's rows and Build's Code, Controls and History: desktop wraps without a scrollbar, a short row never fades, and Tab reaches each filter with its focus ring in full view.
- [ ] **Step 5: Commit** `Filters: wrap on desktop, fade on a phone`

### Task 5: The guide

**Files:** Modify `docs/shader-format.md`, `web/src/pages/Guide.tsx`, `web/src/site.css`

- [ ] **Step 1:** In `docs/shader-format.md`:
  - The opening says in two sentences what the guide is for. After it comes `## Quick start`, five numbered steps: press Build, then New effect, and start from one of the app's effects; press Controls and move one; change a number in Code and watch the preview; make a control of your own with one `uniform` line; press Submit. Use the words that are on the buttons when this is built.
  - "The short version" and all other sections keep their headings, so links to them still work, and keep every rule.
  - File and folder names leave the main text for a last section, `## For people working in the repository`: where the checks live, `effects/lib/common.glsl`, `shared/textures`, the guide's own test, and `effects/README.md`.
  - "Read the file for the full list" becomes a link to that section, which links the file on GitHub, so agents outside the repository can open it.
  - "Check the frame times on the Review page" becomes "check the frames a second in the preview's settings".
- [ ] **Step 2:** `Guide.tsx` collects the `h2` headings while it reads the text. From 900 px they are a list beside the text that stays in view (`<nav aria-label="Contents">`), with the part being read marked. On a phone they are a folded `<details>` above the text, with 44 px lines. "Checklist for an agent" stays in the list.
- [ ] **Step 3:** When the text has arrived and the address has a `#part`, scroll to it, clear of the top bar (`scroll-margin-top`).
- [ ] **Step 4: Check:** `node --test web/lib/guide.test.mjs` passes. Go through `git diff docs/shader-format.md` and name, for every removed line, where its rule is now. `/guide#controls` opens at Controls at both sizes, Back works after a contents link, no code or table makes the page scroll sideways, and `/guide.md` reads well as plain text. Every link opens.
- [ ] **Step 5: Commit** `Guide: a quick start and a contents list`

### Task 6: Your effects remembers its pictures

**Files:** Create `web/src/lib/kept.ts`; modify `web/src/lib/thumbs.ts`, `web/src/pages/Studio.tsx`, `web/src/components/AccountMenu.tsx`, `Account.tsx`

**Interfaces:**
- Produces: in `kept.ts`, `kept(key: string): Promise<string | null>`, `keep(key: string, picture: string): Promise<void>` and `forgetKept(): Promise<void>`, over one IndexedDB store. `pictureOf` gets a fourth argument `remember = false`.

- [ ] **Step 1:** Measure first, on the packed site with the processor slowed 6 times and 30 drafts: the time until the pictures in view are drawn, for the first visit and after a reload. Write both down.
- [ ] **Step 2:** The key is the SHA-256 of the shared shader code in `library`, the manifest and the code, so a change to any of them draws a new picture. Keep the 100 used last. When storage is missing or full, it draws as today and shows no error.
- [ ] **Step 3:** With `remember`, `pictureOf` looks in the store before it joins the queue, so remembered pictures do not wait for one being drawn. Only Your effects passes it. Admin does not: nothing of someone else's is kept on the admin's computer.
- [ ] **Step 4:** Sign out, Leave guest account and Delete my account call `forgetKept()`.
- [ ] **Step 5: Check:** measure again; after a reload the pictures in view appear at once, with no drawing. Edit an effect: its card changes. An effect that stopped the preview is still not drawn. After signing out the store is empty. If the second visit is not clearly faster than in Step 1, leave this task out and tell the owner.
- [ ] **Step 6: Commit** `Your effects: pictures are remembered in the browser`

### Task 7: Check everything together

- [ ] **Step 1:** Remove styles and parts nothing uses any more (`grep` for each). Run what CI runs; all pass:

```bash
node --test tools/effects/params.test.mjs tools/effects/rules.test.mjs tools/effects/live.test.mjs tools/effects/mainimage.test.mjs
node --test web/lib/compile.test.mjs web/lib/guide.test.mjs
web/node_modules/.bin/tsc -p web && node web/build.mjs
```

- [ ] **Step 2:** On the packed site (`node web/dev.mjs --built`), at 375 px and 1280 px: Discover, search, a category, an effect's page, the account menu as visitor, guest and person, the guide, the privacy page. The console shows no errors.
- [ ] **Step 3:** Parts 1 to 4 still hold: a guest submits, the admin approves, the effect is on Discover at once with its colour and picture, and unpublishing removes both.
- [ ] **Step 4:** Read `git diff main` once from start to end. Stop the server by its own process id, `dropdb studio_polish_tmp`, and check `git status` is clean. Ask before pushing.
- [ ] **Step 5: After the owner has merged and it is deployed,** measure the live site again, reading only:
  - The headers of the table in Task 1, and a list older than 60 seconds that answers in under 0.3 s with `x-vercel-cache: STALE`.
  - `/` sends the `Link` header, `/?category=Retro` does not, and the list is requested once.
  - **The target:** in a fresh browser profile, on a connection slowed to 10 Mbit/s with 40 ms delay and with the list cached, the first row of pictures is on screen within 2 seconds. Note the time at 1280 and 375 px.
  - When the owner next publishes something: other effects' pictures still answer `HIT`.

  Tell the owner the numbers, also if the target is missed. Not tested by then: a real phone.

## Changed while building

- **Task 6 was left out.** On the packed site, with the processor slowed 6 times and 30 drafts, the ten pictures in view
  were drawn 1.6 s after the list on a first visit and 0.43 s after it on a reload: the browser already keeps the compiled
  effects. Remembering the pictures could save at most that 0.43 s, which is not worth a store that has to be cleared.
- The account button is not on screen while an effect is edited, so an account cannot be deleted with unsaved text open.
  Leaving the editor saves first, as before.
- Detail levels with long names did not fit the preview settings at 320 px. Three or more choices now take a second line.
- On the local packed site at 10 Mbit/s with 40 ms delay, the first row of pictures was complete after 1.4 s at 1280 px
  and 0.9 s at 375 px, with one request for the list. The live site is still to be measured (Task 7, Step 5).
