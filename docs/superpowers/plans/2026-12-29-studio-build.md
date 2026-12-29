# Studio Build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make an effect without losing work: each draft has its own address, saves by itself, and can be started, edited and submitted comfortably on a phone.

**Architecture:** The server decides what a save may do (history, lock during review, repeated saves). One hook, `useAutosave`, owns saving in the browser. `Studio.tsx` keeps the drafts and the one preview, and shows either the list or the editor depending on the address, so the player survives moving between them. Starting a new effect gets its own page, `/start`.

**Tech Stack:** React 19, React Router 7, TanStack Query 5, CodeMirror, TypeScript, plain CSS, one Node server function, Postgres.

**Spec:** [2026-12-29-studio-revamp-design.md](../specs/2026-12-29-studio-revamp-design.md), "Look and sizes" and Part 3. Mockups: "Simpler" and "Simpler: more pages" of https://claude.ai/artifact/W54mhmJ58Eqnp37JJw3eVK (private to the owner).

## Global Constraints

- Website and its server only. No new libraries, database tables or columns.
- The addresses the Android app downloads from, and the signed list, do not change.
- **No new test files** (owner's rule). Each task is proven by a walk-through on a throwaway local database.
- **Never run against the production database.** `npm run dev` uses it, so do not use that command.
- The site's Content-Security-Policy stays as it is: no `eval`, outside images, fonts or scripts, and no `<style>` elements.
- One main (white) button per screen. Nothing to tap on a phone is under 44 px. Text is at least 14 px, except code and the 12 px labels in the bottom bar.
- "Phone" means under 900 px wide, as in `useWide()`.
- The admin's editor for other people's work keeps its Save button and its layout. It shares the preview, so it gets the Preview settings panel too.
- Merging and releasing are the owner's.

## Decisions for the owner to check

1. **The server will lock an effect while it waits for review.** The design says it already does. It does not: only the page hides Save. With autosave, another open tab could change a waiting effect, so the server has to refuse it.
2. **Starting a new effect is its own page, `/start`.** `/studio/new` would clash with an effect called "New".
3. **"No category" means Other.** An effect started empty is in Other, and Submit then asks for a category, with Other still allowed. A copy keeps the category of the effect it came from.
4. **History shows when each copy was saved, and which are the admin's, but not why it was kept.** The mockup says "Before you submitted" and "While you were editing". Storing that needs a new column, which the design rules out.
5. **The app's own effects, in the admin's list, become a draft only at the first change.** Opening one to look saves nothing.
6. **An effect that stopped the preview does not play by itself next time.** Autosave keeps code that freezes the page, so without this the page would freeze again at every reload.
7. **"Delete my account" stays on the Build page** until part 5, as agreed in part 2.

## Review Focus

Each line is checked in the task named.

1. Code that freezes or stops the preview is saved, and the page still opens afterwards (Task 5).
2. The connection drops while someone types: nothing is lost, it saves once the connection is back, and a save whose answer got lost is not mistaken for a change made elsewhere (Task 1, 2).
3. The same draft in two tabs: the second tab stops saving, keeps its text on screen and offers a way to copy it (Task 2).
4. Signing out, or a session that ends, in another tab while editing: "Not saved", with the text kept (Task 2).
5. Typing and pressing Submit, Back or Delete within 2 seconds: the newest text is submitted, kept, or not brought back to life (Task 2, 3).

## Files

| File | Change |
|---|---|
| `web/lib/store.mjs`, `web/lib/routes.mjs` | When history is kept, the lock during review, repeated saves, `updated_at` in the list |
| `web/lib/auth.mjs`, `web/src/lib/queries.ts` | Signing in returns to the same address |
| `web/src/lib/autosave.ts` (new) | Saving by itself |
| `web/src/lib/leave.tsx` | Saves before it asks |
| `web/src/lib/stopped.ts` (new) | Remembers which effect stopped the preview |
| `web/src/router.tsx`, `web/src/components/Shell.tsx` | `/studio/:id`, `/start` |
| `web/src/pages/Studio.tsx` | Who may enter, the drafts, the one preview, the list |
| `web/src/pages/StudioEditor.tsx` (new) | The editor's top row, More menu, banners and dialogs |
| `web/src/pages/Start.tsx` (new) | Choosing a start and naming it |
| `web/src/lib/drafts.ts` (new) | The `Draft` type, `draftFrom`, `emptyDraft`, `statusOf`, shared by the pages above |
| `web/src/components/Workbench.tsx` | Preview settings panel, small preview, tabs, History as a dialog, read-only |
| `web/src/components/CodeEditor.tsx` | `readOnly` |
| `web/src/components/EffectActions.tsx` | Remix goes to `/start?from=<id>` |
| `web/src/lib/remix.ts` | Deleted: the address now carries the effect |
| `web/src/site.css`, `web/README.md` | Styles; the new addresses |

## Setup

- [ ] Create the branch and commit this plan:

```bash
git switch main && git pull --ff-only
git switch -c studio-build
git add docs/superpowers/plans/2026-12-29-studio-build.md
git commit -m "Docs: plan for the new Build"
```

- [ ] Start the site on a throwaway database, from the repository root:

```bash
createdb studio_build_tmp
export DATABASE_URL=postgres://localhost/studio_build_tmp ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(node -p 'crypto.generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({type:"pkcs8",format:"pem"})')"
node web/import.mjs admin
node web/dev.mjs
```

- [ ] Know the stand-ins: `/dev/sign-in?as=1` is the admin, `?as=2` a person. To be **signed out**, run this in the page, then load any address:

```js
await fetch('/api/auth/signout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
document.cookie = 'session=x; path=/';
```

After every task `web/node_modules/.bin/tsc -p web` prints nothing. Look at pages at 1280 × 860 and 375 × 812.

---

### Task 1: What the server does with a save

**Files:** Modify `web/lib/store.mjs` (`drafts`, `saveDraft`, `submit`, `keepOld`), `web/lib/routes.mjs`

**Interfaces — produces:**
- `PUT /api/drafts/<id>` takes one more field, `keep?: boolean`. Missing means `true`, so pages opened before the deploy keep working.
- `POST /api/drafts/<id>/keep` puts the draft as it is now in its history. Answers `{ ok: true }`; doing it twice adds nothing.
- `GET /api/drafts` also gives `updated_at` for each draft.
- A 409 answer has `code: 'waiting'` when the effect waits for review, and `code: 'changed'` when the draft changed elsewhere.

- [ ] **Step 1: History.** `saveDraft` calls `keepOld` only when `keep !== false`. Add `keepDraft(person, id)`: `ownDraft`, then `keepOld` with its current revision. `submit` does the same before it adds the submission.
- [ ] **Step 2: Lock.** `saveDraft` refuses with 409, `waiting`, "This effect is waiting for review. Withdraw it to change it." when the person has a submission of it with status `submitted`. This holds for the admin's own effects too. `editSubmission` writes the draft directly and is not affected.
- [ ] **Step 3: Repeated saves.** When the update or insert changes no row, read the person's own draft: if its code and manifest (compared as `jsonb`) equal what was sent, answer with its revision. Otherwise refuse as today, with `changed`.
- [ ] **Step 4: Check** with a short `fetch` script as person 2, printing each answer:

| Send | Expected |
|---|---|
| Create, then 3 saves with `keep: false` | History is empty |
| A save without `keep` | One entry, holding the text from before that save |
| `POST …/keep` twice | One more entry |
| The last save again, with the old revision | 200 and the current revision |
| Other text with the old revision | 409, `changed` |
| Submit, then a save | History has the submitted text; the save gives 409, `waiting` |
| Withdraw, then the same save | 200 |
| Person 3 saves or keeps person 2's draft | Refused |

- [ ] **Step 5: Commit** `Studio: the server decides when a save goes into history, and locks an effect in review`

---

### Task 2: Saving by itself

**Files:** Create `web/src/lib/autosave.ts`, `web/src/lib/drafts.ts`. Modify `web/src/lib/leave.tsx`, `web/src/pages/Studio.tsx`

**Interfaces — consumes:** Task 1. **Produces:**

```ts
export type SaveState = { kind: 'saved' | 'saving' | 'waiting' } | { kind: 'failed'; reason: string; stuck: 'changed' | 'signin' | null };
export function useAutosave(draft: Draft | null, check: (d: Draft) => void): {
  state: SaveState;
  touch(): void;                 // after every edit
  flush(): Promise<boolean>;     // saves now; true when everything is saved
  keep(): Promise<boolean>;      // flush, then Save version
  stop(): Promise<void>;         // before deleting: no more saves, and waits for the one on its way
  dirty(): boolean;
};
```

- [ ] **Step 1: The rules.**
  - Saves 2 seconds after the last `touch()`. Only one save is on its way at a time; edits made meanwhile are saved right after it.
  - `check` runs first (`checkManifest`, `checkOnline`). What it throws is the reason, and nothing is sent. Code that does not compile **is** sent.
  - Sends `keep: true` with the first save after a draft is opened, and again once 10 minutes have passed since the last one; otherwise `false`.
  - No connection, 429 and 5xx: "Not saved: no connection" or the server's message, then tries again after 5, 10, 20 and then every 30 seconds, and at once on the browser's `online` event.
  - 409 `changed`: stops for good (`stuck: 'changed'`). 401: stops until the next edit (`stuck: 'signin'`). Any other refusal waits for the next edit.
  - Saves at once when the page is hidden (`visibilitychange`).
- [ ] **Step 2: Leaving.** `useLeaveGuard(dirty, lost, settle?)`. When a link, Back or Sign out is pressed and work is unsaved, it calls `settle` (here `flush`, given up after 4 seconds) and leaves without asking if that worked. Only when it did not: "Leave without saving?". Reloading or closing the tab still uses the browser's own question. The admin's editor passes no `settle` and behaves as now.
- [ ] **Step 3: Use it** in the editor as it is today: the Save button goes, and the line under the name reads "Saving", "Saved" or "Not saved: <reason>" (`aria-live="polite"`, without announcing every "Saving"). For `changed` it adds **Copy my code** and **Reload**; for `signin`, "Sign in again in another tab, then keep typing."
- [ ] **Step 4: Submit, Publish and Delete.** Submit and Publish call `flush()` and stop with the reason if it fails. Delete calls `stop()` first. Opening an earlier save calls `keep()` first, so the text it replaces is in History.
- [ ] **Step 5: Check** in the browser:
  - Type, wait: "Saving", "Saved", and a reload shows the text. Code with a mistake is saved too.
  - A broken control line (`@range(1.0)`): "Not saved: Line 1: …"; Back asks; fixing the line saves.
  - Type and press Back at once: no question, and the text is there again.
  - Type, press Submit within a second as person 2: the admin sees the newest text. Type, press Delete, confirm: the draft stays gone after 5 seconds.
  - Stop the server, type, start it again: it saves by itself. Make a save's answer get lost (server saves, the page's `fetch` rejects): the next save works.
  - Two tabs: the second one stops, keeps its text, and Copy my code copies it. Sign out in another tab: "Not saved", text kept; sign in again, type, saved.
  - Type for a minute: one new entry in History.
- [ ] **Step 6: Commit** `Build: effects save by themselves`

---

### Task 3: An address for each draft

**Files:** Modify `web/src/router.tsx`, `web/src/components/Shell.tsx:37-79`, `web/src/pages/Studio.tsx`, `web/lib/auth.mjs:9,105-138`, `web/src/lib/queries.ts:38`. Create `web/src/pages/StudioEditor.tsx`

**Interfaces — consumes:** `useAutosave`. **Produces:** `/studio` is the list, `/studio/<id>` the editor; `signInHref(next)` accepts `/`, `/admin`, `/studio`, `/studio/<id>`, `/start` and `/start?from=<id>`.

- [ ] **Step 1: One page for both.** `/studio` and `/studio/:id` show `<Studio />`, and `Shell` gives them one `Boundary` key, `'studio'`, so the drafts and the player stay. The footer stays hidden on both. Build is marked as the current page on `/studio…` and `/start`.
- [ ] **Step 2: Move the editor** into `StudioEditor.tsx`. The address decides what is open; `editing` goes. Editing from the list adds a step to go back over; the back link uses that step when there is one, and otherwise replaces the address with `/studio`. The list keeps its place and filters.
- [ ] **Step 3: An address that is not yours.** "This is not one of your effects", with a link "Your effects". The same words whether it belongs to someone else or does not exist. For the admin the app's own effects open.
- [ ] **Step 4: Signing in.** The `signin` cookie carries the address itself, encoded, instead of a number. Both when it is written and when it is read, it must match this whole pattern, or `/studio` is used:

```js
/^\/(?:admin|start(?:\?from=[a-z][a-z0-9]{0,39})?|studio(?:\/[a-z][a-z0-9]{0,39})?)?$/
```

  `signInHref` uses the same pattern. Cancelling at GitHub still goes to Discover.
- [ ] **Step 5: Check.** Reload, Back, Forward and a bookmark of `/studio/<id>`; one player for list and editor, no WebGL warnings in the console; someone else's and a made-up id; signed out at `/studio/<id>`, then guest: lands there and is told it is not theirs. Call `start` and read its cookie for each allowed address, and for `//evil.example`, `/studio/../admin`, `/studio/x%0d%0a` and `https://evil.example`, which all become `/studio`. A real GitHub sign-in cannot be tested locally; say so in the hand-over.
- [ ] **Step 6: Commit** `Build: each effect has its own address`

---

### Task 4: Starting a new effect

**Files:** Create `web/src/pages/Start.tsx`. Modify `web/src/router.tsx`, `web/src/pages/Studio.tsx`, `web/src/components/EffectActions.tsx:23`. Delete `web/src/lib/remix.ts`

**Interfaces — consumes:** `draftFrom(base, id, title)`, `emptyDraft(id, title)` from `drafts.ts`; `signInHref`. **Produces:** `/start`, and `/start?from=<id>` for Remix.

- [ ] **Step 1: Choosing.** The starts are the app's own effects.
  - Desktop: title "Pick a start", the pictures in a grid, the chosen one playing beside it, then **Start with <name>** (main) and **Start empty**.
  - Phone: one effect fills the screen and plays. Swipe or use the arrow buttons to change. **Start with this** (main) and **Start empty** at the bottom. Use the swipe rules of `PhoneView` in `Discover.tsx`; move them into a shared `useSwipe` instead of copying them.
- [ ] **Step 2: Naming.** A dialog: "Name your effect", "You get your own copy of <name>. It is saved as you work.", **Start** and Cancel. **The effect is saved before the dialog closes.** A refusal (name in use, 10 effects for a guest or 50 for others) shows in the dialog and keeps what was typed. After that `/studio/<id>` replaces `/start` in the history, so Back goes to the list.
- [ ] **Step 3: Remix.** `/start?from=<id>` opens the naming dialog over that effect, for the app's own effects and your own published ones. Anything else: "You can remix the app's own effects and your own." Old `/studio?from=<id>` links are sent on to it.
- [ ] **Step 4: Signed out.** `/start` can be looked at by anyone. Pressing Start with this, Start empty or Remix asks: guest, or GitHub, which returns to `/start?from=<id>`. Someone without effects who opens `/studio` signed out still sees today's welcome page. `remix.ts` and its uses go.
- [ ] **Step 5: Check** both widths: swipe ten starts, Back leaves in one press; start with one, start empty; a name in use, a name with no letters, a guest's 11th effect; Remix as admin, person and signed out; reduced motion; blocked person sees why not.
- [ ] **Step 6: Commit** `Build: pick a start first, then name it`

---

### Task 5: The editor

**Files:** Modify `web/src/pages/StudioEditor.tsx`, `web/src/components/Workbench.tsx`, `web/src/components/CodeEditor.tsx`, `web/src/lib/thumbs.ts`, `web/src/site.css`. Create `web/src/lib/stopped.ts`

**Interfaces — produces:** `useWorkbench(library, cur, { readOnly?, historyTab? })`. The admin's editor passes `historyTab: true` and keeps History as a tab. `markTrying(id)`, `markFine(id)`, `stoppedLastTime(id)` in `stopped.ts` (localStorage).

- [ ] **Step 1: The top row.** Back, the name as a field, the save status, **Submit** (main; **Publish** for the admin) and **More**: Save version, History, Category, Delete, and Unpublish for the admin. The Category field above the tabs goes. The effect's id does not change with its name.
- [ ] **Step 2: Dialogs.** History opens as a dialog: "Opening one puts it in the editor. The newest 30 are kept.", each with its time, and "Changed by the admin" where it is. Category opens as a dialog. Submit asks for it when it is Other.
- [ ] **Step 3: Preview settings.** One panel for Alert, Where it plays, Detail, Background picture and the speed, opened by one button on the preview. Pause stays on the picture. On a phone it is a sheet from the bottom. The warning about a slow effect stays visible without opening it.
- [ ] **Step 4: On a phone.** A small preview (96 px wide) stays at the top while the page scrolls, with Code and Controls directly below. Tapping it makes it full screen, and Close, Escape or Back returns. The canvas is never moved to another place in the page, because it would lose its picture: only its styles change.
- [ ] **Step 5: Waiting for review.** The name, code and controls are read-only, with a line at the top, "Waiting for review. Withdraw it to change it.", and **Withdraw** in place of Submit. The admin's note for "Changes asked" shows in the same place until the next submission.
- [ ] **Step 6: Code that stops the preview.** `markTrying` before an effect loads; `markFine` after it ran for 2 seconds or the page is left normally. When `stoppedLastTime`, the editor and the list open it without playing: "This effect stopped the preview last time." and **Play**. `pictureOf` draws no picture of it. An edit alone does not start it again; Play does.
- [ ] **Step 7: Check** both widths, as person 2 and as the admin:
  - Every item in More; an earlier save opened, then the replaced text found in History.
  - Submit from Other asks for the category; Cancel submits nothing.
  - Settings change the preview; nothing to tap under 44 px at 375; the keyboard reaches everything, and focus returns when a panel closes.
  - Waiting: nothing can be typed or dragged; Withdraw unlocks it without a reload.
  - A shader with a very long loop: the preview stops, the text is saved, a reload opens the page, and the code can be fixed.
  - The admin's editor on a waiting effect and on a saved draft works as before, with Save and the History tab.
- [ ] **Step 8: Commit** `Build: a calmer editor that works on a phone`

---

### Task 6: Your effects

**Files:** Modify `web/src/pages/Studio.tsx`, `web/src/components/Browse.tsx` (`Card`), `web/src/site.css`, `web/README.md`

- [ ] **Step 1: The list.** Title "Your effects", **New effect** (main) to `/start`. Each card: a real preview picture, the name, and one line: "Draft", "Waiting for review", "Published", "In the app", or "Changes asked: <note>", cut to two lines. Search, category, status and sort appear from 9 effects up. Nothing yet: one sentence and **New effect**.
- [ ] **Step 2: Desktop.** A click shows an effect in the preview beside the list, starting with the one edited last. Under it: name, "Draft, saved today at 14:05" (from `updated_at`), **Edit** (main), **Submit** where it is possible, and **More** (Delete). Each card also has a pencil, "Edit <name>", which is a link next to the card's button, not inside it. A waiting effect has no pencil and offers **Withdraw**.
- [ ] **Step 3: Phone.** Tapping a card opens the editor. No preview and no pencil on the list.
- [ ] **Step 4: Guests** see one line at the end: "You are a guest, so your effects stay in this browser. Sign in with GitHub to keep them anywhere."
- [ ] **Step 5: Check** with 0, 1, 8, 9 and 52 effects, both widths; each status; a long note; Submit and Withdraw from the list; pictures update after an edit; the list keeps its place after editing.
- [ ] **Step 6:** Add `/start`, `/studio/<id>`, `keep` and the lock to `web/README.md`. **Commit** `Build: your effects with their real previews`

---

### Task 7: Check everything together

- [ ] **Step 1:** Run what CI runs; all pass:

```bash
node --test tools/effects/params.test.mjs tools/effects/rules.test.mjs tools/effects/live.test.mjs tools/effects/mainimage.test.mjs
node --test web/lib/compile.test.mjs web/lib/guide.test.mjs
web/node_modules/.bin/tsc -p web && node web/build.mjs
```

- [ ] **Step 2:** On the packed site (`node web/dev.mjs --built`), at 375 px and at 1280 px: signed out, open Dark magic, Remix, continue as guest, name it, edit, watch it save, reload, submit. As the admin ask for changes with a note; as the guest see the note, fix, submit again; as the admin approve; see it on Discover. The console shows no errors beyond the one 409 that asks for the terms.
- [ ] **Step 3:** Parts 1 and 2 still hold: terms on the first submission, Discover's preview, swiping, Share, Remix, and publishing an update of one of the app's own effects.
- [ ] **Step 4:** Compare with the mockups at 1280 × 900 and 390 × 844, and list the differences for the owner. Read `git diff main` once from start to end.
- [ ] **Step 5:** Stop the server, `dropdb studio_build_tmp`, and check `git status` is clean. Hand over with what was not tested: a real phone, a real GitHub sign-in. Ask before pushing.

## Changed while building

- The preview on a phone is the band from the approved mockup (a third of the screen), and 96 px only while someone types.
- History opens in the place of the code, not in a dialog. The category is in the More menu.
- A draft may be unfinished: the server saves code that does not compile yet, and only submitting and publishing are strict.
