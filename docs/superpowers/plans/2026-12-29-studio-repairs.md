# Studio Repairs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the four broken journeys on the Studio site: first submission, unsaved work, blocking guests, and reviewing on a phone.

**Architecture:** Dialogs move inside the router, so links and navigation work in them. One small module, `leave.tsx`, owns the question "Leave without saving?" for every way out of an editor. The other two repairs are a route pattern and a narrow-screen path in the admin page.

**Tech Stack:** React 19, React Router 7 (`useBlocker`), TanStack Query 5, TypeScript, one Node server function, Postgres.

**Spec:** [2026-12-29-studio-revamp-design.md](../specs/2026-12-29-studio-revamp-design.md), Part 1. Parts 2 to 5 each get their own plan when the part before is merged.

## Global Constraints

- Website and its server only. No new libraries, database tables or columns.
- The addresses the Android app downloads from, and the signed list, do not change.
- **No new test files** (owner's rule). Each task is proven by a walk-through instead: see it fail, change it, see it pass.
- **Never run against the production database.** `npm run dev` uses it, so do not use that command. Use the setup below.
- No visual redesign here. The new look arrives with Part 2.
- Merging and releasing are the owner's.

## Review Focus

Each line is checked in the task named.

1. Changing a filter or search while an editor has unsaved work: no question, nothing lost (Task 2).
2. The network drops and a background refresh fails while editing: the editor and its text stay (Task 2).
3. Signing out with unsaved work, then pressing Cancel: still signed in, text still there (Task 2).
4. Pressing browser Back twice while the question is open: one question, and Cancel keeps the text (Task 2).
5. A draft opened on a phone is published or sent to review: the page returns to the list, not to an empty screen (Task 4).

## Files

| File | Change |
|---|---|
| `web/src/main.tsx`, `web/src/router.tsx` | `DialogProvider` moves into the root route |
| `web/src/lib/leave.tsx` (new) | The one guard for unsaved work |
| `web/src/pages/Studio.tsx` | Uses the guard; keeps the editor when a refresh fails |
| `web/src/pages/Review.tsx` | Uses the guard; keeps the editor when a refresh fails; phone review |
| `web/src/components/Shell.tsx` | Sign out asks first |
| `web/lib/routes.mjs` | Blocking accepts guests' negative numbers |

## Setup

- [ ] Create the branch and commit the approved documents:

```bash
git switch -c studio-repairs
git add docs/superpowers/specs/2026-12-29-studio-revamp-design.md docs/superpowers/plans/2026-12-29-studio-repairs.md
git commit -m "Docs: design for the Studio revamp, and the plan for its repairs"
```

- [ ] Start the site on a throwaway database, from the repository root:

```bash
createdb studio_repairs_tmp
export DATABASE_URL=postgres://localhost/studio_repairs_tmp ADMIN_GITHUB_ID=1
export EFFECTS_SIGNING_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256)"
node web/import.mjs admin
node web/dev.mjs
```

Accounts: `http://127.0.0.1:5180/dev/sign-in?as=1` is the admin, `?as=2` is a person. "Phone" below means a 375 by 812 window.

After every task run `npx tsc -p web` and expect no output. End commit messages with the `Co-Authored-By` line the session gives.

---

### Task 1: Submitting for the first time works

**Files:** Modify `web/src/main.tsx:14-18`, `web/src/router.tsx:14-16`

**Interfaces:** Produces: `useAsk()` works in every component under the root route, and dialogs may contain `Link`. Its signature does not change.

- [ ] **Step 1: See it fail.** As person 2, make an effect and press Submit for review. Expected: the whole page goes blank, and the console says `Cannot destructure property 'basename'`.
- [ ] **Step 2: Move the provider.** Remove `DialogProvider` from `main.tsx`. In `router.tsx` the root route becomes:

```tsx
element: <DialogProvider><Shell /></DialogProvider>,
errorElement: <RouteFailed />,
```

- [ ] **Step 3: See it pass.** Repeat step 1. Expected: "Before your first submission" opens; "Read the full terms" opens `/terms` in a new tab; Cancel shows "Not submitted."; Accept and submit shows "Waiting for review".
- [ ] **Step 4: Check a crash in a dialog.** Temporarily put `{(() => { throw new Error('try'); })()}` in the body of the New effect dialog and press New effect. Expected: "This page stopped working" with a Reload button, not a blank page. Remove the line; `git diff` must not show it.
- [ ] **Step 5: Commit** `Studio: the first submission no longer blanks the page`

### Task 2: Unsaved work is never dropped silently

**Files:** Create `web/src/lib/leave.tsx`. Modify `web/src/pages/Studio.tsx:27,58-67,73-75,108-114,205`, `web/src/pages/Review.tsx:86-113,471-476,487`, `web/src/components/Shell.tsx:36-37`

**Interfaces:**
- Consumes: `useAsk()` inside the router (Task 1).
- Produces, from `web/src/lib/leave.tsx`:

```tsx
type Ask = ReturnType<typeof useAsk>;
/** For a page with an editor. [lost] is the sentence that says what would be lost. */
export function useLeaveGuard(dirty: () => boolean, lost: () => string): void;
/** True when nothing is unsaved, or the person chose Leave. Does not switch the guard off. */
export function mayLeave(ask: Ask): Promise<boolean>;
/** Switches the guard off until the page is opened again. For after sign-out or deleting the account. */
export function dropLeaveGuard(): void;
```

- [ ] **Step 1: See it fail.** As person 2, change the code of a saved effect, then press Discover in the menu. Expected: no question, and the change is gone on return.
- [ ] **Step 2: Write `leave.tsx`.** Decisions:
  - The current guard is one module variable, set when the page mounts and cleared when it unmounts. React Router supports one blocker at a time, so only the two editors use the hook.
  - The hook reads `dirty` and `lost` through a ref, so it always sees the latest text.
  - `useBlocker` blocks only when the guard is on, `dirty()` is true **and the pathname changes**. Filters change only the query, so they never ask.
  - When the blocker's `state` becomes `blocked`, ask once, then call `proceed()` or `reset()` on the latest blocker, held in a ref.
  - The hook also owns `beforeunload`, for reload, closing the tab and the GitHub sign-in link.
  - Copy: title `Leave without saving?`, the `lost()` sentence, button `Leave`.
- [ ] **Step 3: Use it in both editors.** Replace each page's own `beforeunload` effect.
  - `Studio.tsx`: `lost` is `Your changes to ${cur.manifest.title} would be lost.` `pick()` switches drafts without leaving, so it keeps its own question, with the same words.
  - `AdminEditor` in `Review.tsx`: `lost` is `Your changes to the code are not saved yet.` Its Back button calls `mayLeave(ask)`.
  - `Forget` in `Studio.tsx`: call `dropLeaveGuard()` after the account is deleted, before `location.href = '/'`.
- [ ] **Step 4: Sign out asks first.** In `Shell.tsx`, `signOut` runs in this order: `mayLeave(ask)`, the existing guest question, `dropLeaveGuard()`, then the sign-out request. Stopping at either question changes nothing.
- [ ] **Step 5: Keep the editor when a refresh fails.** These pages now replace an open editor with an error if a later refresh fails:
  - `Studio`: show the error only when `me.isError && me.data === undefined`.
  - `Loader`: show the error only when `library.data` or `drafts.data` is missing.
  - `Queue` in `Review.tsx`: move the two `editing` branches above the loading and failed checks.
- [ ] **Step 6: See it pass**, each with an unsaved change, in Build and then in the admin's editor:

| Do this | Expect |
|---|---|
| Menu link, then Cancel | Still in the editor, text intact |
| Menu link, then Leave | The other page opens; no second question |
| Browser Back twice, then Cancel | One question; text intact |
| Sign out, then Cancel | Still signed in, text intact |
| Sign out, then Leave | Signed out, on Discover; asked once |
| Reload | The browser's own warning |
| Add `?status=draft` through a filter chip in the Build list | No question; the change is still there when the effect is opened |
| Save, then a menu link | No question |

- [ ] **Step 7: Check the failed refresh.** In Build and in the admin's editor, make a change, stop `dev.mjs`, wait over 60 seconds, then switch the browser offline and online. Expected: the editor and text stay. Start the server again; Save works.
- [ ] **Step 8: As a guest,** make a change and press Leave in the header. Expected: the unsaved question, then the guest question; Cancel on the second keeps the account and the text.
- [ ] **Step 9: Commit** `Studio: ask before unsaved work is lost`

### Task 3: Guests can be blocked and unblocked

**Files:** Modify `web/lib/routes.mjs:111`

**Interfaces:** `POST /api/admin/people/<number>/block` accepts a negative number. `store.setBlocked` already works with one.

- [ ] **Step 1: Make a guest and see it fail.** `G` is the guest's `githubId`, a negative number:

```bash
S=http://127.0.0.1:5180; J='Content-Type: application/json'
G=$(curl -s -X POST -H "Origin: $S" -H "$J" -H 'Cookie: session=x' -d '{}' $S/api/auth/guest | node -pe 'JSON.parse(require("fs").readFileSync(0)).githubId')
A=$(curl -si "$S/dev/sign-in?as=1" | grep -i '^set-cookie' | sed 's/^[^:]*: //;s/;.*//')
curl -s -w '\n%{http_code}\n' -X POST -H "Origin: $S" -H "$J" -H "Cookie: $A" -d '{"blocked":true}' "$S/api/admin/people/$G/block"
```

Expected: `{"error":"Not found"}` and `404`.

- [ ] **Step 2: Change the pattern** to `/api/admin/people/(-?[0-9]{1,18})/block`, as the admin draft addresses have. Restart `dev.mjs`.
- [ ] **Step 3: See it pass.** Repeat the last command: `{"ok":true}` and `200`. The guest shows under Blocked people, and Unblock there removes them. Blocking person 2 still answers `200`; blocking `1` still answers `400`, "You cannot block yourself."
- [ ] **Step 4: Check the effect of a block.** Submit an effect as a guest in the browser, then block them from Check it. Expected: their waiting effect leaves the queue, and their next save says "Your account has been blocked."
- [ ] **Step 5: Commit** `Admin: guests can be blocked and unblocked`

### Task 4: Review opens on a phone

**Files:** Modify `web/src/pages/Review.tsx:42-53,114,163-165,196-209`

**Interfaces:** Consumes: `useWide()` from `web/src/lib/useWide.ts` (true from 900 px). `Check` and `DraftPreview` keep their props.

- [ ] **Step 1: See it fail.** On a phone, as admin with one waiting effect and one saved draft, tap each card. Expected: only an outline changes.
- [ ] **Step 2: Waiting effects.** On a narrow screen a tap also calls `setOpen(s)`, which shows the existing `Check` page. Nothing plays until Play is pressed, as now.
- [ ] **Step 3: Saved drafts.** Add the state `draftOpen: string`, holding `${github_id}/${id}`.
  - On a narrow screen a tap sets it, sets `picked`, and scrolls to the top.
  - When it is set, the screen is narrow and the tab is `drafts`, find the draft in `drafts.data` (not the filtered list) and return a `Frame` with `keepStage`. Its stage is a `back` button labelled "Saved drafts", aligned left, above `DraftPreview`. Its side holds the title as a hidden `h1`. If the draft is gone, show the list.
  - `onPublished` clears `draftOpen` before it refreshes.
  - In the list, render `DraftPreview` only when the screen is wide. On a phone it now runs unseen in the hidden stage.
- [ ] **Step 4: See it pass**, on a phone:

| Do this | Expect |
|---|---|
| Tap a waiting effect | Its review page; nothing plays; Approve is off |
| Play, then Approve and publish | Back on the list, "is published" |
| Reject another, with a note | Back on the list, "was rejected" |
| Tap a saved draft | Its preview, and Edit the code, Send to review or Publish as on desktop |
| Edit the code, then back | The same draft's preview |
| Send to review | Back on the list with the message, not an empty screen |
| Widen the window to 1280 with a draft open | The normal desktop list with that draft picked |

- [ ] **Step 5: Desktop is unchanged.** At 1280 px a tap still only picks, and "Check it" opens the review.
- [ ] **Step 6: Commit** `Admin: waiting effects and drafts open on a phone`

### Task 5: Check everything together

- [ ] **Step 1: Run what CI runs**, from the root. Expect all tests to pass, no type errors, and a finished build:

```bash
node --test tools/effects/params.test.mjs tools/effects/rules.test.mjs tools/effects/live.test.mjs tools/effects/mainimage.test.mjs web/lib/compile.test.mjs web/lib/guide.test.mjs
npx tsc -p web
node web/build.mjs
```

- [ ] **Step 2: One full pass on the packed site.** Run `node web/dev.mjs --built` with the same settings. At 375 and 1280 px: a guest makes and submits an effect, the admin approves it, it shows on Discover. The console has no errors, security-policy ones included.
- [ ] **Step 3: Clean up.** Stop `dev.mjs`, then `dropdb studio_repairs_tmp`. `git status` shows no stray files.
- [ ] **Step 4: Hand over.** Tell the owner what was checked and what was not, and ask before pushing or opening a pull request.
