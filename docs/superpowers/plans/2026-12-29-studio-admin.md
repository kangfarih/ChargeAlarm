# Studio Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin can clear the whole queue on a phone: one address and one screen for each waiting effect, and the next one opens after each decision.

**Architecture:** `Admin.tsx` checks who may enter, sends old links on, and shows one of three groups by the address. Each group is its own file with its own queries, so one failure stays in its group. Waiting effects and drafts play in the shared `useWorkbench` preview, with a new option that waits for Play; published and reported effects play in `EffectScreen`. The server checks that what is approved, sent or published is what the admin saw.

**Tech Stack:** React 19, React Router 7, TanStack Query 5, TypeScript, plain CSS, one Node server function, Postgres.

**Spec:** [2026-12-29-studio-revamp-design.md](../specs/2026-12-29-studio-revamp-design.md), "Look and sizes" and Part 4. Mockups: `SAdmin`, `SAdminPhone` and `SReviewPhone` on "Simpler", and "Admin: library and people" on "Simpler: more pages", of https://claude.ai/artifact/W54mhmJ58Eqnp37JJw3eVK (private to the owner).

## Global Constraints

- Website and its server only. No new libraries, database tables or columns.
- The addresses the Android app downloads from, and the signed list, do not change.
- **No new test files** (owner's rule). Each task is proven by a walk-through on a throwaway local database.
- **Never run against the production database.** `npm run dev` uses it, so do not use that command.
- The site's Content-Security-Policy stays as it is: no `eval`, outside images, fonts or scripts, and no `<style>` elements.
- One main (white) button per screen. Nothing to tap on a phone is under 44 px. Text is at least 14 px, except code and the 12 px labels in the bottom bar.
- "Phone" means under 900 px wide, as in `useWide()`.
- Pages opened before the deploy keep working: every new field sent to the server is optional there.
- Merging and releasing are the owner's.

## Decisions for the owner to check

1. **A new effect has no picture in the list until you play it.** Today the page draws pictures of waiting effects and drafts by running their code, before you press Play. That breaks the rule that nothing runs until Play, so the list shows the published picture for an update, and otherwise a letter. The mockups show pictures there. After you play one, its picture appears.
2. **Saved drafts wait for Play too.** They now include half-written code, because effects save by themselves.
3. **The server will refuse an outdated decision.** An author's draft can now change while you look at it, so "Publish" or "Send to review" could send code you never saw. The page tells the server which version you saw; if it changed, you see the new one and decide again. Approve does the same.
4. **Reports are in the same list as waiting effects,** after them, as in the mockup. A report has its own screen: the reason, who sent it, **Close report** (main), **Unpublish**, and Block under More.
5. **The Maker and Sort menus and the Refresh button go,** as in the mockups. Searching "guest" finds guests. Waiting is oldest first, drafts newest first, published A to Z. The lists refresh by themselves when you return to the window.
6. **Long unchanged code is folded** in an update ("120 unchanged lines", press to open), so a small change to a long effect can be read on a phone. A new effect always shows all its code. The list also says when an update changes the effect's name, which today is not shown.
7. **Code is shown without the colours of the mockup.** Added and removed lines are marked, as now.
8. **Your own drafts open in Build** when you press Edit, because there they save by themselves.

## Review Focus

Each line is checked in the task named.

1. A waiting effect that freezes the page: opening the list, its address or a reload runs none of its code (Task 2, 3).
2. The author saves, submits or withdraws while the admin looks or edits: nothing unseen goes public, and the admin's text stays on screen (Task 1, 4).
3. The lists refresh while an effect plays, a note is typed or code is edited: none of it restarts or is lost (Task 3, 4).
4. A decision that fails, by a lost connection or an effect that is gone: the note is kept, and a decision that did arrive is not shown as an error on the wrong effect (Task 3).
5. One list fails to load: the others work, and the page never says "Nothing is waiting" when it does not know (Task 2, 3).

## Addresses

| Address | Shows |
|---|---|
| `/admin` | Review: the list; on desktop also its first item |
| `/admin/review/<number>`, `/admin/reports/<number>` | One waiting effect; one report |
| `/admin/review/<number>/edit` | Editing its code |
| `/admin/library/published`, `…/published/<id>` | Published effects; one of them |
| `/admin/library/drafts`, `…/drafts/<person>/<id>`, `…/edit` | Saved drafts; one; editing it |
| `/admin/library/categories`, `…/categories/<name>` | Categories; the effects of one |
| `/admin/people` | Blocked people |

Old links: `?tab=waiting` and `reports` go to `/admin`; `drafts`, `published` and `categories` to their page in Library (with `maker` as the category's name); `blocked` to `/admin/people`. `q` is kept. Anything unknown goes to `/admin`. `/admin/library` goes to Published.

## Files

| File | Change |
|---|---|
| `web/lib/store.mjs`, `web/lib/routes.mjs` | What the admin saw is checked; the published name in the queue |
| `web/lib/returns.mjs` | Signing in returns to an admin address |
| `web/src/lib/stopped.ts` | Also remembers which code has played well in this visit |
| `web/src/components/Workbench.tsx`, `EffectScreen.tsx` | Waiting for Play |
| `web/src/router.tsx`, `web/src/components/Shell.tsx` | The addresses; one page for all of `/admin`; "Admin" as the title on a phone |
| `web/src/pages/Admin.tsx` (new) | Who may enter, old links, groups, the message line |
| `web/src/pages/admin/data.ts` (new) | Types, one query for each list, `personOf` |
| `web/src/pages/admin/parts.tsx` (new) | `AdminFrame`, `Row`, `ItemHead`, `ListState` |
| `web/src/pages/admin/Queue.tsx`, `Changes.tsx` (new) | Review; the code and its changes |
| `web/src/pages/admin/Editor.tsx` (new) | The admin's editor, moved |
| `web/src/pages/admin/Published.tsx`, `Drafts.tsx`, `Categories.tsx`, `People.tsx` (new) | One list each |
| `web/src/pages/Review.tsx` | Emptied task by task, deleted in Task 7 |
| `web/src/site.css`, `web/README.md` | Styles; the addresses |

## Setup

- [ ] The branch `studio-admin` starts from `main` at a315cc8 and already exists. Commit this plan:

```bash
git add docs/superpowers/plans/2026-12-29-studio-admin.md
git commit -m "Docs: plan for the new Admin"
```

- [ ] Start the site on a throwaway database, from the repository root:

```bash
createdb studio_admin_tmp
export DATABASE_URL=postgres://localhost/studio_admin_tmp ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(node -p 'crypto.generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({type:"pkcs8",format:"pem"})')"
node web/import.mjs admin blackhole lava
node web/dev.mjs
```

- [ ] `/dev/sign-in?as=1` is the admin, `?as=2` a person; Continue as guest makes a guest. Fill the database through the site's own API: two published effects, one of them person 2's; an update of that one; a new effect from a guest; two saved drafts, one that does not compile; two reports; one blocked guest and one blocked person.

After every task `web/node_modules/.bin/tsc -p web` prints nothing. Look at pages at 1280 × 860, 920 × 700 and 375 × 812.

---

### Task 1: The server acts only on what the admin saw

**Files:** Modify `web/lib/store.mjs` (`approve`, `submitTheirDraft`, `publishTheirDraft`, `saveAdminDraft`, `queue`), `web/lib/routes.mjs:94-99`, `web/lib/returns.mjs`

**Interfaces — produces:**
- `POST /api/admin/submissions/<n>/approve` takes `{ picture, seen?: { manifest, glsl } }`.
- `POST /api/admin/drafts/<person>/<id>/submit` takes `{ revision?: number }`, and `…/publish` takes `{ picture, revision?: number }`.
- 409 `code: 'changed'` when the text or revision is no longer that one. Without the field, as today.
- `PUT /api/admin/drafts/<person>/<id>`: 409 `code: 'waiting'` when that effect waits for review; 409 `code: 'changed'` when the revision is old.
- `GET /api/admin/submissions` also gives `published_title: string | null`.

- [ ] **Step 1: Approve.** After `waiting(client, number)`, compare `seen.glsl` with the row's code and `seen.manifest` with its manifest as `jsonb`. Different: "This effect was changed since you opened it. Check it again."
- [ ] **Step 2: Drafts.** Read `revision` with the row that is locked `for update`, and compare. Different: "The author changed this draft since you opened it. Check it again."
- [ ] **Step 3: Editing a draft.** `saveAdminDraft` locks the person's row in `people` first, as `saveDraft` does, then refuses when a submission with status `submitted` exists: "This effect is waiting for review now. Edit it from Review." Otherwise the edit would be in the draft but not in what is approved.
- [ ] **Step 4: Signing in** may return to the admin addresses. Replace `admin` in `RETURNS` by:

```js
admin(?:\/(?:review|reports)\/[0-9]{1,9}|\/library(?:\/(?:published|drafts|categories))?|\/people)?
```

- [ ] **Step 5: Check** with a short `fetch` script, printing each answer:

| Send | Expected |
|---|---|
| Approve with the code from before an edit by the admin | 409 `changed`, nothing published |
| Approve with the right code; approve without `seen` | 200 |
| Approve or reject a withdrawn one | 409 `gone`, as now |
| Person 2 saves; then send to review, or publish a guest's draft, with the old revision | 409 `changed` |
| The same with the new revision, and without one | 200 |
| Person 2 submits; then the admin saves that draft | 409 `waiting` |
| `start?next=` with `/admin/review/12`, `/admin/people` | Kept |
| `start?next=` with `/admin/../studio`, `/admin/review/12x`, `/admin//evil.example` | `/studio` |

- [ ] **Step 6: Commit** `Studio: approve, send and publish only what the admin saw`

---

### Task 2: The groups, their addresses, and waiting for Play

**Files:** Create `web/src/pages/Admin.tsx`, `pages/admin/data.ts`, `pages/admin/parts.tsx`, `pages/admin/People.tsx`. Modify `router.tsx`, `Shell.tsx`, `stopped.ts`, `Workbench.tsx`, `EffectScreen.tsx`, `site.css`

**Interfaces — produces:**

```ts
// data.ts: the types now in Review.tsx, and one hook for each list, so a page asks only for what it shows
export const useWaiting, useReports, useAdminDrafts, usePublished, useAdminCategories, useBlocked;
export const personOf: (name: string | null, githubId: string) => string;   // the name, or "account 123"
// parts.tsx
export function AdminFrame(p: { list: ReactNode; stage?: ReactNode; head?: ReactNode; open: boolean; children?: ReactNode }): JSX.Element;
export function Row(p: { to: string; title: string; sub: ReactNode; img?: string; draw?: () => Promise<string | null>; tint?: number[]; current: boolean }): JSX.Element;
export function ItemHead(p: { title: string; lead: ReactNode; back: string; more?: { label: string; run: () => void; bad?: boolean }[] }): JSX.Element;
export function ListState(p: { query: UseQueryResult; empty: string; filtered: boolean; count: number }): JSX.Element | null;
// stopped.ts, for this visit only
export const markPlayed: (glsl: string) => void;
export const hasPlayed: (glsl: string) => boolean;
// Workbench.tsx
useWorkbench(library, cur, { historyTab?, wait? })   // wait: hold with Play until hasPlayed(cur.glsl)
// EffectScreen.tsx
EffectScreen({ effect: Pick<Listed, 'id' | 'version' | 'built_in' | 'thumb'>, idle?, wait?, onFull? })
```

- [ ] **Step 1: Addresses.** `/admin` and `/admin/*` show `<Admin />`; `Shell` gives them one `Boundary` key, `'admin'`, and no footer. On a phone the top bar says "Admin" on the lists. An open item has its own top bar with Back, and hides the site's bars, as the editor in Build does.
- [ ] **Step 2: Admin.tsx.** Not signed in: "Only the admin can open this page", with a sign-in link that returns to this address. Then the old links (replacing the address), the tabs Review, Library, People, and under Library: Published, Drafts, Categories. Tabs are links with `aria-current`. One message line (`aria-live="polite"`, with an optional Undo) stays when the next item opens and goes at the next action.
- [ ] **Step 3: AdminFrame.** Desktop: list 250 px, preview, details, as in the mockup; from 900 to 1099 px the list is 200 px and the preview at most 220 px wide. Phone: the list, or the open item, never both; the list keeps its place when you come back. Actions are fixed at the bottom of an open item on a phone, 48 px high, above the phone's own bar (`safe-area-inset-bottom`), and never cover the last line of code.
- [ ] **Step 4: Lists.** Each query has `refetchOnWindowFocus: true`. `ListState` shows loading, the failure with Try again, or the empty text, for its own list only. Search appears from 9 rows up, as in Build.
- [ ] **Step 5: Waiting for Play.** With `wait`, the bench loads nothing and shows the item's picture or letter with **Play**. Play runs it at once, also with reduced motion on. `markPlayed` when an effect has run for `FINE_AFTER`; the same code then starts by itself for the rest of the visit. A `Row` draws a picture only for code that `hasPlayed`. The bench and the page key on number and code, not on the object, so a refreshed list changes nothing that plays.
- [ ] **Step 6: People.** "Blocked people", "They can still look around, but not make or submit effects.", each with "Guest" (a negative number) or "GitHub account" and **Unblock**. None: "Nobody is blocked."
- [ ] **Step 7:** The other addresses still show the old page's tabs until their task: `Admin.tsx` renders the old `Queue` with the matching tab. Old and new never show together.
- [ ] **Step 8: Check** both widths: every old link; Back and reload; a person who is not the admin; signed out, then in; unblock a guest and a person; stop one route in the browser and see only that list fail.
- [ ] **Step 9: Commit** `Admin: groups with their own addresses, and people`

---

### Task 3: Review

**Files:** Create `pages/admin/Queue.tsx`, `pages/admin/Changes.tsx`. Modify `Review.tsx` (its Waiting and Reports tabs and `Check` go), `site.css`

**Interfaces — consumes:** Task 1 (`seen`, `published_title`) and Task 2. **Produces:** `Changes({ now, before }: { now: string; before: string | null })`; `nextAfter(list: QueueItem[], key: string): QueueItem | undefined`, the one after it, else the first of the rest.

- [ ] **Step 1: The list.** Waiting effects, oldest first, then reports. The line under the name is "New", "Update" or "Reported: <reason>", in one line. On desktop `/admin` shows the first item without changing the address. Both empty: "Nothing is waiting". If one of the two lists failed, that is said in its place, and "Nothing is waiting" is not shown.
- [ ] **Step 2: One waiting effect.**
  - Heading: the name, then "New, in Magic, by guest-a1b2c3" or "Update by …", with ", with your changes" when the admin edited it, and "Renames <old> to <new>" when the name changes.
  - Before Play: "Read the code first. A bad effect can freeze this page." After: "It runs", or what is wrong. "Light enough for phones" comes from `heavyCode` and needs no Play; otherwise each heavy line is named, as now.
  - Then `Changes`, then **Reject** and **Approve** (main). Approve is off until it has run, and off again when it stopped.
- [ ] **Step 3: Changes.** Line numbers of the new code; added and removed lines are marked by colour and by + and −. In an update, more than 8 unchanged lines in a row fold to 3 on each side of a button "120 unchanged lines". The same code: "The code is the same." A new effect, and a pair too large to compare, shows all of it.
- [ ] **Step 4: Reject** opens a dialog: "What should they change?", "They see this note on their effect.", a field (1,000 letters), Cancel and **Reject**. It closes only once the server answered; a failure shows in it with the note kept. Closed by accident, the note is still there for the same effect during the visit.
- [ ] **Step 5: More.** Time it (off until it has run; the answer shows under "It runs"), Edit the code (`…/edit`), Block this person (not for the admin's own).
- [ ] **Step 6: After a decision,** the next item replaces the address, so Back goes to the list and not to a finished effect; the message says "Lava is published." After the last: "Nothing is waiting", with the message above it. Buttons stay off until the lists have been read again, and focus goes to the new heading.
- [ ] **Step 7: When it did not work.**
  - `gone`: the message "This submission was withdrawn or already handled.", then the next item.
  - `changed`: the new code is loaded, has to be played again, and the message says so.
  - No answer (connection or timeout): read the list again. Gone from it: treat it as decided, "It is no longer waiting." Still there: say it did not work, and stay.
  - An address of something handled: "This one is no longer waiting", with a link to Review.
- [ ] **Step 8: A report:** the published picture with Play (`EffectScreen` with `wait`), the reason in full, "from person3, 28 December", **Unpublish** and **Close report** (main), and Block <author> under More. Unpublish asks first, as now, and closes every report of that effect. An effect no longer published offers only Close report.
- [ ] **Step 9: Check** both widths:
  - Clear a queue of an update, a new effect and a report on the phone size without going back once.
  - A shader with a very long loop: the list, its address and a reload stay quick; Play stops it and Approve is off.
  - While one plays and a note is half typed, submit another as person 2 and return to the window: the list grows, nothing restarts.
  - Withdraw as person 2, then Approve. Stop the server, Reject, start it, Reject again: the note was kept. Make the answer to an Approve get lost.
  - Two windows: edit in one, approve in the other. Block the author of two waiting effects. Reports fail to load.
  - Tab, Enter and Escape reach and close everything; a 400-line update; 375 px has nothing sideways to scroll except code.
- [ ] **Step 10: Commit** `Admin: review an effect on one screen, and go on to the next`

---

### Task 4: Editing someone's code

**Files:** Create `pages/admin/Editor.tsx`. Modify `Review.tsx` (`AdminEditor` and `AdminBench` move out), `Queue.tsx`, `Admin.tsx`

**Interfaces — consumes:** `useWaiting`, `useAdminDrafts`, `useWorkbench(…, { historyTab: true, wait: true })`. **Produces:** the two `…/edit` addresses.

- [ ] **Step 1:** Move the editor to its addresses. It keeps its Save button, tabs and wording. The address is the way back: the browser's Back asks when something is not saved, as now.
- [ ] **Step 2:** It works on a copy made once, when the address opens. An effect that leaves the list meanwhile, or a list that fails, does not close it or change its text.
- [ ] **Step 3:** After Save the lists are read again before going back, so Review shows, plays and approves the saved code. Code that played in the editor does not wait for Play again.
- [ ] **Step 4: Refusals** keep the text on screen, with **Copy my code**. `changed`: "The author changed this draft since you opened it." `waiting` and `gone`: the server's words. Move the copy button out of `SaveLine` in `StudioEditor.tsx` into a shared `CopyCode({ glsl })` in `components/bits.tsx`.
- [ ] **Step 5: Check:** edit, save and approve a waiting effect, and find the author's own version in their History; Back with unsaved text; reload on `…/edit`; as person 2 save, submit and withdraw while the admin edits; a half-written draft can be opened and repaired.
- [ ] **Step 6: Commit** `Admin: editing has its own address`

---

### Task 5: Published effects and saved drafts

**Files:** Create `pages/admin/Published.tsx`, `pages/admin/Drafts.tsx`. Modify `Review.tsx` (`DraftPreview` and both tabs go)

- [ ] **Step 1: Published.** Rows: picture, name, "kangfarih, version 3". Open: it plays by itself, as on Discover; "In Magic and Space. Published 21 December." (the categories come from `useAdminCategories`, and are left out while they are not there); **Unpublish**, which asks first; "It leaves this site and the list in the app. Phones that installed it keep it." On desktop the first is open.
- [ ] **Step 2: Drafts,** newest first. Rows: "guest-a1b2c3, today", and "Changed since version 2" where one is out. Open: waits for Play, then "It runs" or what is wrong.

| Whose | Main | Also |
|---|---|---|
| The admin's own | Publish | Edit, to `/studio/<id>` |
| A guest's | Send to review | Publish, Edit the code |
| Someone with GitHub | Send to review | Edit the code |

  On a phone Edit is under More. Both main actions are off until it has run. The two questions asked first, and the note about the terms, keep their words. Both send the `revision` that was played.
- [ ] **Step 3: Afterwards** the next draft opens on desktop and the list on a phone; the message says where it went. `changed`: the new code loads and waits for Play.
- [ ] **Step 4: Check** both widths: unpublish; send, then find it in Review; publish a guest's with and without accepted terms; a draft that does not compile; person 2 types while the admin looks, then Send; search by maker and by "guest"; none of either.
- [ ] **Step 5: Commit** `Admin: published effects and saved drafts in the library`

---

### Task 6: Categories

**Files:** Create `pages/admin/Categories.tsx`. Modify `Review.tsx` (`CategoryList` and the tab go), `site.css`

- [ ] **Step 1: The list.** Name and how many. Desktop: drag by the handle, or the arrow keys on it, as now. Phone: up and down buttons of 44 px, off at the ends, and focus stays on the button of the category that moved. Other is last and cannot move. **New category** opens a dialog that stays open with the reason when the name is refused.
- [ ] **Step 2: Saving the order.** The order changes at once and is saved one second after the last press, or when the page is left, so five presses make one new signed list. A refused order goes back to the server's, with the reason.
- [ ] **Step 3: One category.** "Magic", "9 effects. Press one to add it or take it out." Those in it come first; the order is set when it opens, so nothing moves under the finger. A tick or a plus on each picture, and its categories under the name. Pressing works as now, with Undo, and an effect that leaves its last category goes to Other. The Show menu goes; search appears from 9 effects up. Rename and Delete are under More, not for Other. Renaming replaces the address.
- [ ] **Step 4: Check** both widths: five quick presses on Down make one request; leave within the second and the order is saved; a refused save goes back; rename one with a space and an &, then reload its address; delete the open one; take an effect out of its last category, then Undo; two quick presses on one effect; an address of a deleted category says so.
- [ ] **Step 5: Commit** `Admin: categories that can be sorted on a phone`

---

### Task 7: Check everything together

- [ ] **Step 1:** Delete `Review.tsx` and the styles and parts nothing uses any more (`grep` for each). Put the addresses in `web/README.md`. **Commit** `Admin: remove the old page`
- [ ] **Step 2:** Run what CI runs; all pass:

```bash
node --test tools/effects/params.test.mjs tools/effects/rules.test.mjs tools/effects/live.test.mjs tools/effects/mainimage.test.mjs
node --test web/lib/compile.test.mjs web/lib/guide.test.mjs
web/node_modules/.bin/tsc -p web && node web/build.mjs
```

- [ ] **Step 3:** On the packed site (`node web/dev.mjs --built`), at 375 px and at 1280 px: a guest submits; the admin asks for changes; the guest fixes and submits again; the admin edits, approves, sorts it into a category, sees it on Discover and unpublishes it. The console shows no errors.
- [ ] **Step 4:** Parts 1 to 3 still hold: Build plays, saves and publishes as before (its bench got a new option), Discover's preview plays by itself, and a guest can be blocked and unblocked.
- [ ] **Step 5:** Compare with the mockups at 1280 × 860 and 390 × 844, and list the differences for the owner. Read `git diff main` once from start to end.
- [ ] **Step 6:** Stop the server, `dropdb studio_admin_tmp`, and check `git status` is clean. Hand over with what was not tested: a real phone. Ask before pushing.

## Changed while building

- Tasks 2 to 6 went in as one commit: the old page could not be taken apart in steps without building throwaway halves.
- What was just decided stays on screen until the next one opens. Otherwise "no longer waiting" showed for a moment.
- The admin's editor has the same top bar as Build at every width. With a title above the code, a phone showed no code.
- Deleting a category also moved every effect without a row in `effect_categories` to Other. It now moves only the effects
  that were in that category alone. This fault was older than this plan.
- The lists are also read again when the window gets the focus back, not only when its tab does.
