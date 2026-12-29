# Studio Discover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the site the simpler look, and make Discover take a visitor from an effect to using, sharing or remixing it, with a phone view that swipes between effects.

**Architecture:** Colours and sizes become CSS variables that every page uses, so Build, Admin and Guide change look without changing layout. `Shell` owns the page menus and whether search is open. Discover stays mounted while effects are opened, and one `Actions` component serves the preview, the full screen view and the phone. Remix opens Build at `/studio?from=<id>`.

**Tech Stack:** React 19, React Router 7, TanStack Query 5, TypeScript, plain CSS, one Node server function, Postgres.

**Spec:** [2026-12-29-studio-revamp-design.md](../specs/2026-12-29-studio-revamp-design.md), "Look and sizes" and Part 2. Mockups: the pages "Simpler" and "Simpler: more pages" of https://claude.ai/artifact/W54mhmJ58Eqnp37JJw3eVK (private to the owner).

## Global Constraints

- Website and its server only. No new libraries, database tables or columns.
- The addresses the Android app downloads from, and the signed list, do not change.
- **No new test files** (owner's rule). Each task is proven by a walk-through on a throwaway local database.
- **Never run against the production database.** `npm run dev` uses it, so do not use that command.
- The site's Content-Security-Policy stays as it is: no outside images, fonts or scripts, and no `<style>` elements.
- One main (white) button per screen. Nothing to tap on a phone is under 44 px. Text is at least 14 px, except code and the 12 px labels in the bottom bar.
- "Phone" means under 900 px wide, as in `useWide()`. Touch screens wider than that also get the 44 px sizes.
- Build, Admin and Guide keep their layouts. Only their colours and sizes change here.
- Merging and releasing are the owner's.

## Decisions for the owner to check

1. **The account menu arrives now, not in part 5.** Guide moves into it on a phone, so it has to exist. "Delete my account" stays on the Build page until part 5, together with its line in the privacy page.
2. **The glow around the preview goes now,** because the Discover mockup has none. The other visual fixes stay in part 5.
3. **Remix on your own effect** is checked against your account's number, not your name, through one small new address, `/api/mine`.
4. **Signing in with GitHub from Remix** remembers the effect in that browser tab. Part 3 replaces this when each draft gets its own address.
5. **Your own effect has no Report button.** Its actions are Use in the app, Remix and Share.

## Review Focus

Each line is checked in the task named.

1. Opening an effect must not rebuild the page: the list keeps its place, and the phone view does not flash between effects (Task 3, 4).
2. A link to an effect that is not in the loaded part of the list still opens, and swiping from it works (Task 4).
3. Back after swiping through ten effects returns to the list in one press (Task 4).
4. Cancelling the share sheet shows no error; a browser that refuses the clipboard still gives the link (Task 5).
5. Remix with an effect that is neither built in nor yours, or with a made-up id, explains itself instead of breaking (Task 6).

## Files

| File | Change |
|---|---|
| `web/src/site.css`, `web/index.html`, `web/src/components/CodeEditor.tsx` | New colours and sizes |
| `web/src/components/Icon.tsx` (new) | The site's icons |
| `web/src/components/Shell.tsx` | Top bar, bottom bar, search state; one key for all of Discover |
| `web/src/components/AccountMenu.tsx` (new) | The account menu |
| `web/src/components/Dialog.tsx` | A dialog can close by a tap outside it |
| `web/src/pages/Discover.tsx` | The list, the preview, full screen, the phone view |
| `web/src/components/EffectActions.tsx` (new) | Use in the app, Share, Remix, Report |
| `web/src/components/EffectScreen.tsx` | Pause and Full screen as icons on the picture |
| `web/src/pages/Studio.tsx`, `web/src/lib/remix.ts` (new), `web/src/lib/queries.ts` | Opening Build with a copy; which effects are yours |
| `web/lib/store.mjs`, `web/lib/routes.mjs` | `/api/mine` |
| `web/src/pages/Legal.tsx` | "Explore" becomes "Discover" |

## Setup

- [ ] Create the branch and commit this plan:

```bash
git switch main && git pull --ff-only
git switch -c studio-discover
git add docs/superpowers/plans/2026-12-29-studio-discover.md
git commit -m "Docs: plan for the new Discover"
```

- [ ] Start the site on a throwaway database, from the repository root:

```bash
createdb studio_discover_tmp
export DATABASE_URL=postgres://localhost/studio_discover_tmp ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256)"
node web/import.mjs admin
node web/dev.mjs
```

- [ ] Know the stand-ins: `/dev/sign-in?as=1` is the admin, `?as=2` a person. The dev server signs a visitor without a session in as the admin. To be **signed out**, run this in the page, then load any address:

```js
await fetch('/api/auth/signout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
document.cookie = 'session=x; path=/';
```

- [ ] As person 2, make and submit an effect called "Mine"; as the admin, approve it. Later tasks use it. Someone else's effects are the ones the import published.

After every task `web/node_modules/.bin/tsc -p web` prints nothing. Look at pages at 1280 × 860 and 375 × 812.

---

### Task 1: The look and the sizes

**Files:** Modify `web/src/site.css`, `web/index.html:8`, `web/src/components/CodeEditor.tsx:44-47`

**Interfaces:** Produces these variables, which every later task uses:

| Variable | Desktop | Phone or touch |
|---|---|---|
| `--control` (buttons, icon buttons, tabs) | 36px | 44px |
| `--main` (main button on an effect or review, class `big`) | 40px | 48px |
| `--field` (text fields, selects) | 36px | 44px |

- [ ] **Step 1: Colours.** In `:root`: `--room #0b0f0e`, `--panel #151b19`, `--raised #1f2725`, `--line #26302d`, `--edge #6f7b77`, `--ink #f4f7f6`, `--soft #a0aba7`, `--code #0b0f0e`. `--mint`, `--bad` and `--heart` stay. Set `theme-color` in `index.html` to `#0b0f0e`.
- [ ] **Step 2: Written-out greens.** Replace every remaining green-tinted value with the matching variable or a neutral: lines 53, 55, 60, 62, 64, 94, 102, 104, 115, 136, 137, 140, 174, 176 and 255 of `site.css`. `rgb(3 26 20 / x)` becomes `rgb(11 15 14 / x)`; light green washes become `rgb(244 247 246 / x)`. In `CodeEditor.tsx`, the active line uses a neutral wash; selection stays mint. Mint is left only in good news (`.badge.published`, "Saved"), sliders and the code editor.
- [ ] **Step 3: Main button and marks.** `button.main` is `--ink` on `--room` text, with no shadow; hover is white. Links are `--ink`, underlined. Focus rings, the current card, the current menu item and the picked category use `--ink`. The current menu item is bold, with no line under it.
- [ ] **Step 4: Sizes.** Add the three variables in `:root`, and the larger values in one `@media (max-width: 899px), (pointer: coarse)` block. Buttons, `.choice button`, `.filters button`, `button.small`, inputs and selects use them, with fully round ends (textareas 16 px corners). Body text is 15 px on desktop and 16 px on a phone; `.small` is 14 px. Page titles are 28 px, and 26 px on a phone.
- [ ] **Step 5: Pictures and tabs.** Card pictures are 9 / 16 with 16 px corners. `.filters` are plain words, 26 px apart (22 px on a phone), with no background; the picked one is bold. Delete the shadow on `.stage > .screen` and the lift on `.card:hover`.
- [ ] **Step 6: Look at every page** at both widths: `/`, `/studio` (list and editor), `/admin` (all six tabs and one review), `/guide`, `/terms`, a missing page, and one dialog. Expected: no green left except the list in Step 2, nothing cut off or overlapping, no sideways scrolling.

Check sizes on each page at 375 px. Expected: an empty list, apart from links inside sentences and the Admin category tools, which part 4 replaces:

```js
[...document.querySelectorAll('button,a,select,input')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 44).map(e => [e.textContent.slice(0, 30), e.getBoundingClientRect().height])
```

- [ ] **Step 7: Commit** `Studio: a simpler look, and one set of sizes`

### Task 2: The menus

**Files:** Create `web/src/components/Icon.tsx`, `web/src/components/AccountMenu.tsx`. Modify `web/src/components/Shell.tsx`, `web/src/components/Dialog.tsx:44-60`, `web/index.html:5`, `web/src/site.css:23-32,197-203`, `web/src/pages/Legal.tsx`

**Interfaces:**
- Produces: `Icon({ name: IconName; size?: number })`, 20 px unless given. `IconButton({ icon, label, onClick, className? })`, a round `--control` button with `aria-label`. Shell passes `<Outlet context={{ searching, setSearching }} />`, typed `SearchContext`.
- `Modal` takes `light?: boolean`: a press outside the dialog's rectangle closes it.

- [ ] **Step 1: Icons**, all `viewBox="0 0 24 24"`, no fill, `currentColor`, line 2 wide with round ends:

| Name | Shape |
|---|---|
| search | `<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>` |
| close | `<path d="M6 6l12 12M18 6L6 18"/>` |
| share | `<path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/>` |
| more | `<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>` |
| pause | `<path d="M9 6v12M15 6v12"/>` |
| play | `<path d="M8 5l11 7-11 7z"/>` |
| full | `<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>` |
| discover | `<rect x="4" y="4" width="6" height="16" rx="2"/><rect x="14" y="4" width="6" height="16" rx="2"/>` |
| build | `<path d="M12 5v14M5 12h14"/>` |
| admin | `<path d="M5 13l4 4L19 7"/>` |
| person | `<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>` |

- [ ] **Step 2: Top bar, desktop.** 60 px, stays in view. The app icon, then Discover, Build, Guide, and Admin for the admin; at the right, Search (only on Discover) and the account button: a circle with the first letter of the name. Signed out, that is a "Sign in" button.
- [ ] **Step 3: Phone.** The top bar is 64 px and scrolls away. On Discover it shows the title "Discover" as the page's `h1`, Search and the account button; elsewhere the app icon and name. The account button shows even when signed out, with the person icon. A bottom bar stays in view with Discover, Build, and Admin for the admin: icon over a 12 px label, 48 px high, plus `env(safe-area-inset-bottom)`. Add `viewport-fit=cover` to the viewport tag, and matching space at the end of the page. The bottom bar is hidden while `main.editing` or `main.checking` is on screen.
- [ ] **Step 4: Account menu**, a `Modal` with `light`. On desktop it is a 280 px panel under the button; on a phone, a sheet from the bottom. In order: the name, with "Guest, in this browser only" for guests; Sign in with GitHub (main button; guests and signed out); Guide (phone only); Get the app; Terms; Privacy; a line; Sign out, or Leave guest account. Picking an item closes the menu first. Sign out keeps the order from the repairs: `mayLeave(ask)`, the guest question, `dropLeaveGuard()`, the request.
- [ ] **Step 5: Words.** In `Legal.tsx`, "Explore" becomes "Discover" and "Explore effects" becomes "Discover effects".
- [ ] **Step 6: See it work**, at both widths:

| Do this | Expect |
|---|---|
| Open the menu as a guest, a person, the admin and signed out | The right items for each |
| Press Escape, tap outside, tap an item | It closes; the focus returns to the account button |
| With unsaved work in Build, Sign out, then Cancel | Still signed in, text intact |
| Phone: open an effect in the Build editor | No bottom bar, and "Build effects" leads back |
| Phone: scroll any page to its end | The last line is above the bottom bar |

- [ ] **Step 7: Commit** `Studio: a slimmer top bar, a bottom bar on phones, and an account menu`

### Task 3: The list and the preview

**Files:** Modify `web/src/pages/Discover.tsx`, `web/src/components/EffectScreen.tsx`, `web/src/components/Shell.tsx:25`, `web/src/site.css`

**Interfaces:**
- Consumes: `SearchContext`, `IconButton`, `Modal`.
- Produces: `EffectScreen({ effect, onFull? })`. `Stage({ effect, onFull? })` in `Discover.tsx`, which Task 5 gives its actions.

- [ ] **Step 1: See the rebuild.** On desktop, run `document.querySelector('.grid').dataset.same = 'yes'`, click another effect, and read it back. Expected: gone. `Boundary` is keyed by the address, so every click rebuilds the page.
- [ ] **Step 2: Keep Discover.** Key `Boundary` with `'discover'` for `/` and `/effects/…`, and with the address otherwise. Expected: the mark is still there after clicking, and a crash on one page still clears when you go to another.
- [ ] **Step 3: The list.** Title "Discover" (28 px; on a phone it is in the top bar). Under it one row: the categories, with the sort at its end, showing its current value and no label beside it (`aria-label="Sort"`). No "Make your own". Cards show only the picture and the name. The number of effects shows only while searching; otherwise it stays for screen readers. On a phone the sort shows only while searching.
- [ ] **Step 4: Search.** The Search icon opens a field in place of the title, focused, with a close icon. Closing it, or Escape in the field, clears the words, hides it and puts the focus back on the icon. An address with `?q=` opens with search showing.
- [ ] **Step 5: Sizes on desktop.** `main.discover` is a 286 px preview column, a 56 px gap, then the list, with 40 px at the page edges. The preview is `min(620px, 100vh - 260px)` high, at least 380 px, and stays in view. At 1280 px the grid has 5 columns with 24 × 16 px gaps; on a phone 2, with 20 × 14 px.
- [ ] **Step 6: The preview.** Under the picture: the name (22 px), then "by <maker>" with the Guest tag, or "Comes with the app", and the likes when there are any. On the picture at the bottom, two round dark buttons: Pause or Play, and Full screen.
- [ ] **Step 7: Full screen, desktop.** A `Modal` over the whole window: Close at the top left, the phone in the middle (as high as the window minus 80 px), and the same details and actions on its right. While it is open the preview beside the list shows only its picture, so one effect plays at a time. The address does not change.
- [ ] **Step 8: See it work:**

| Do this | Expect |
|---|---|
| Open `/` on desktop | The first effect plays beside the list |
| Scroll far down, click an effect | It plays in the preview; the list has not moved; the address is `/effects/<id>` |
| Pick a category and a sort, open an effect, reload | The same category, sort and effect |
| Search "magic", then close search | The matches and their number, then the full list |
| Search something that matches nothing | "No effects match", and a button that shows all |
| Set `PAGE` to 6 for a moment, scroll down | More effects load. Put it back to 24 |
| Full screen, then Escape | Back to the list, the focus on the Full screen button |
| Turn on reduced motion | The picture is still, with Play |

- [ ] **Step 9: Commit** `Discover: a calmer list, and search behind an icon`

### Task 4: An effect on a phone

**Files:** Modify `web/src/pages/Discover.tsx`, `web/src/site.css:133-137`

**Interfaces:**
- Consumes: `EffectScreen`, `Modal`, and the list query's `items`, `hasNextPage` and `fetchNextPage`.
- Produces: `PhoneView({ effect, items, more, onOpen, onClose })`.

- [ ] **Step 1: One view for all effects.** The full screen `Modal` keeps the same key while effects change, so it does not close and open. From the top: Close (left) and Pause or Play (right), since effects can flash; the effect behind everything; at the bottom, over a fade to `--room`, the name (26 px), the maker and likes, the actions, and the strip.
- [ ] **Step 2: The strip.** The list's pictures, 52 × 84 px with 12 px corners, 10 px apart, scrolling sideways, `aria-label="More effects"`. The open one is outlined and scrolls into view. An effect that is not in the loaded list comes first. Reaching the end loads more.
- [ ] **Step 3: Swiping.** On the picture, a sideways move of at least 60 px that is 1.5 times more sideways than up or down opens the next effect (to the left) or the one before (to the right). Ignore moves that start within 24 px of the screen's edge, which belong to the phone's own Back. Nothing happens past either end. The picture has `touch-action: pan-y`.
- [ ] **Step 4: Back.** Opening from the list adds one step to the history and marks it as coming from the list. Changing effect inside the view replaces that step and keeps the mark. Close goes back one step when the mark is there; otherwise it replaces the address with the list's. Filters stay in the address throughout.
- [ ] **Step 5: See it work**, on a phone:

| Do this | Expect |
|---|---|
| Scroll down, tap an effect, Close | The list at the same place |
| Tap an effect, swipe ten times, browser Back | The list, in one press |
| Close, then browser Back | Not the effect again |
| Open `/effects/<id>` directly for an effect outside the first page, swipe left | The first effect of the list |
| Swipe fast through several | One effect playing at the end, and no "too many WebGL contexts" warning in the console |
| Open `/effects/nosuch` | "This effect could not be opened", and Close leads to the list |
| Use only the keyboard | Every picture in the strip can be reached and opened; the focus stays in the view |

- [ ] **Step 6: Commit** `Discover: swipe between effects on a phone`

### Task 5: Use in the app, Share and Report

**Files:** Create `web/src/components/EffectActions.tsx`. Modify `web/src/pages/Discover.tsx:111-144`

**Interfaces:** Produces `EffectActions({ effect: Listed, mine: boolean })`. `useReport` moves here unchanged. `mine` is `false` until Task 6.

- [ ] **Step 1: Which actions.** Use in the app is the `big` main button everywhere.

| Effect | Desktop, after the main button | Phone |
|---|---|---|
| Built in, or yours | Remix, Share | Remix, Share icon |
| Someone else's | Share, Report | Share icon, More icon with Report |

  Remix appears with Task 6.
- [ ] **Step 2: Use in the app.** A dialog, "Find it in the app". On desktop: "On your phone, open Battery Alarm, then **Effects**, **<category>**, **<name>**." On a phone the sentence starts at "Open Battery Alarm". The category is the first of `effect.categories`. Buttons: Done, and Get the app, a link to `APP`. On a phone it is a sheet from the bottom.
- [ ] **Step 3: Share** `location.origin + '/effects/' + id`, without filters. On a touch screen with `navigator.share`, open the phone's share sheet with the name as title; if the person cancels (`AbortError`), do nothing. Otherwise copy the link; the button reads "Link copied" for 2 seconds and says so to screen readers. If copying is refused, show the link in a dialog, selected, to copy by hand.
- [ ] **Step 4: See it work:** each row of the table in Step 1; the category named for an effect in two categories; Share on desktop, pasted; Share with `navigator.clipboard.writeText` made to fail; Share cancelled on a phone (a stand-in `navigator.share` that rejects with `AbortError`); Report signed out, as a guest, from the phone's More menu and in full screen, with the report showing in Admin.
- [ ] **Step 5: Commit** `Discover: use an effect in the app, and share it`

### Task 6: Remix

**Files:** Create `web/src/lib/remix.ts`. Modify `web/lib/store.mjs`, `web/lib/routes.mjs:76`, `web/src/lib/queries.ts`, `web/src/components/EffectActions.tsx`, `web/src/pages/Studio.tsx:35-58,71-82,217-255,332-337`

**Interfaces:**
- Server: `store.mine(person): Promise<string[]>`, the ids of versions where `listed` and `owner` is that person. `GET /api/mine`, role `person`, answers them, never cached.
- `remix.ts`: `rememberRemix(id: string): void` and `takeRemix(): string | null`, which reads and removes it. Kept in `sessionStorage` under `remix`; a browser that refuses storage just forgets.
- `queries.ts`: `useMine(): string[]`, empty when signed out, blocked or failed; key `['mine', githubId]`.

- [ ] **Step 1: The server.** Add the function and the route. Signed out it answers 401; person 2 gets `["mine"]`; the admin gets the imported effects, not "mine".
- [ ] **Step 2: The button.** Remix shows when `effect.built_in` or `useMine()` has the id, and goes to `/studio?from=<id>`.
- [ ] **Step 3: Build takes it.** When `/studio` opens with `from`, or `takeRemix()` returns an id, take it off the address (`replace`) and open the New effect dialog titled "Remix <name>", with only the Name field. It starts from the built-in effect's code, or for your own from `/api/effects/<id>/source`. Do this once: React runs effects twice in development, and must not open two dialogs. Cancel leaves the person on their list.
- [ ] **Step 4: Signed out.** `/studio?from=<id>` shows the welcome page as now. Continue as guest keeps `from` in the address, so the dialog follows. Sign in with GitHub calls `rememberRemix(id)` first. Discover forgets a remembered id when it opens, so a cancelled sign-in does not surprise anyone later.
- [ ] **Step 5: Not allowed.** If the id is neither built in nor yours, show "You can remix the app's own effects and your own." and stay on the list.
- [ ] **Step 6: See it work:**

| Do this | Expect |
|---|---|
| As person 2, Remix a built-in effect, name it, save | The editor with a copy that runs; the original is unchanged |
| As person 2, open "Mine" | Remix is there. As the admin it is not |
| Remix "Mine" | A second draft with the published code |
| Signed out, Remix, Continue as guest | The name question for that effect, once |
| Signed out, Remix, press Sign in with GitHub, then open `/dev/sign-in?as=2&next=/studio` | The name question for that effect |
| Do the same, but open Discover before signing in | No question on Build |
| Open `/studio?from=<someone else's>`, then `/studio?from=nosuch` | The sentence from Step 5, and the list |
| Remix, then a name already in use | The message that says so, as in New effect |

- [ ] **Step 7: Commit** `Discover: remix the app's effects and your own`

### Task 7: Check everything together

- [ ] **Step 1: What CI runs**, from the root. Expect every test to pass, no type errors and a finished build:

```bash
node --test tools/effects/params.test.mjs tools/effects/rules.test.mjs tools/effects/live.test.mjs tools/effects/mainimage.test.mjs web/lib/compile.test.mjs web/lib/guide.test.mjs
web/node_modules/.bin/tsc -p web
node web/build.mjs
```

- [ ] **Step 2: The packed site.** Run `node web/dev.mjs --built` with the same settings. At 375 and 1280 px, signed out: open Discover, search, open an effect, Use in the app, Share, Remix as a guest, submit it; approve it as the admin; find it on Discover. The console has no errors, security-policy ones included, apart from the expected 409 that asks for the terms.
- [ ] **Step 3: The repairs still hold.** First submission shows the terms; a menu link, Back and Sign out ask before unsaved work is lost; a waiting effect and a draft open on a phone in Admin.
- [ ] **Step 4: Compare with the mockups** at 1280 × 900 and 390 × 844: Discover, search, an effect on a phone, Use in the app, the account menu. List any difference for the owner.
- [ ] **Step 5: Clean up.** Stop `dev.mjs`, then `dropdb studio_discover_tmp`. `git status` shows no stray files.
- [ ] **Step 6: Hand over.** Say what was checked and what was not (a real phone, a real GitHub sign-in, the phone's own share sheet), and ask before pushing or opening a pull request.
