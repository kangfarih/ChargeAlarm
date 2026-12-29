# Default Effects From the Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner picks the app's default effects in the Studio. Phones get new defaults, and new versions of them, by themselves the next time the app is opened online. Without a connection the 12 effects in the app still work.

**Architecture:** The signed list gets one more field, `defaults`: effect ids in order. The app reads it when it opens and downloads what is missing or older, with the code that already checks, saves and replaces downloads. The effects in the app package stay as the safety copy.

**Tech Stack:** Kotlin and Jetpack Compose (app); one Node server function, Postgres, React 19 and TypeScript (Studio).

## How it is today

- `Effects.all` is the 12 built-in effects, each replaced by a newer download of the same id, then the other downloads.
- `Catalog.refresh` fetches and checks the signed list when the app opens and when the Effects tab is shown. Downloads happen only on a press.
- The live list has 20 published effects. The three measured are 49 to 54 KB each, code and picture together.
- If an update of a built-in effect does not run on a phone, the alarm shows the built-in version. Any other download has no such fallback.
- `docs/privacy-policy.md` says that the app uses the internet when the Effects tab is shown. It already does so when the app opens, so the text needs correcting anyway.

## Global Constraints

- **Older apps keep working.** `schema` stays 1 and no existing field of `catalog.json` changes. Older apps read only the fields they know.
- **A list without `defaults` means exactly today's behaviour**: nothing downloads by itself, and nothing is hidden.
- Everything downloaded is checked against the signed list, as now.
- Nothing is downloaded or replaced while an alarm rings, tests included.
- An alert never loses its effect: no download is deleted because the default list changed.
- `water` and `danger` are always defaults, because new alerts start with them.
- Android and the Studio only. The Mac app does not read the online list.
- No new test files (owner's rule). Never test against the production database: `npm run dev` uses it, so use `node web/dev.mjs` with a throwaway one.
- Never edit generated files. Merging and releasing are the owner's.

## Decisions for the owner to check

1. **Only defaults update by themselves.** Effects a person downloaded keep their Update button.
2. **It works on mobile data too,** about 50 KB for each effect, only when something is new. The app must be opened: a phone where nobody opens the app keeps what it has, and its alarms work as before.
3. **The person's own settings stay.** Speed, intensity and controls are kept where the new version still has them; a changed control goes back to the author's value.
4. **Taking an effect off the list stops its automatic updates.** It stays in the Effects tab while it is published, used by an alert, or was downloaded by the person. Otherwise it is hidden, not deleted.
5. **Unpublishing a default takes it off the list,** except the app's own effects, which stay on it until you take them off.
6. **At most 30 defaults,** so a first start stays about 1.5 MB or less at today's sizes.
7. **The order shows under "All".** "For you" stays sorted for each person, and a default the app downloaded by itself does not count there as something they like.
8. **A new version that fails on someone's phone is replaced by the version before it.** Today only the built-in effects have this.
9. **The Studio page is a third Library page, "Default in app",** instead of a switch on each effect: the app's own effects have no page under Published, and the order needs a list.

## Files

| File | Change |
|---|---|
| `web/schema.sql`, `web/import.mjs` | Table `defaults`, filled once with the 12 built-in effects |
| `web/lib/publishing.mjs`, `web/lib/store.mjs`, `web/lib/routes.mjs` | `defaults` in the signed list; reading and saving it |
| `web/src/pages/admin/Defaults.tsx` (new), `Categories.tsx`, `Published.tsx`, `data.ts`, `parts.tsx`, `../Admin.tsx` | The Library page |
| `android/…/Catalog.kt` | Read `defaults`, fetch them, safer replacing |
| `android/…/Effects.kt`, `EffectView.kt` | Order, "came by itself" mark, the version before |
| `android/…/EffectsScreen.kt`, `Likes.kt`, `MainActivity.kt` | What the tab shows, "For you", starting the fetch |
| `docs/privacy-policy.md`, `effects/README.md`, `web/README.md` | Say what happens now |

## Task 1: The server keeps and signs the list

- [ ] **Table.** In `web/schema.sql`:

```sql
-- The effects every phone gets by itself, in the order the app lists them.
create table if not exists defaults (
  id       text primary key,
  position int not null
);
```

- [ ] **First fill.** In `web/import.mjs`, right after the built-in effects moved in, and only while the table is empty: `insert into defaults (id, position) select id, position from builtins where not exists (select 1 from defaults)`.
- [ ] **Signing.** `saveList` reads the ids in order, keeps those that are published or built in, and passes them to `signList`, which adds `defaults` next to `categories`.
- [ ] **Saving.** `setDefaults(ids)` in `store.mjs`, in one transaction behind `lockList`. Refuse with a plain sentence: not a list of 1 to 30 different ids; an id neither published nor built in; `water` or `danger` missing. Then replace the rows and call `resign`.
- [ ] **Two windows.** The page also sends the list it started from. If the saved one differs, answer 409 "The list changed meanwhile. Refresh and try again."
- [ ] **Unpublish** deletes the id from `defaults` unless it is built in.
- [ ] **Routes,** admin only: `GET /api/admin/defaults`, and `PUT /api/admin/defaults` through `publicly`, like the category routes.
- [ ] **Check** on a throwaway database: run the import twice (12 rows, order unchanged); add, reorder and remove; each refusal above; unpublish a default. After each change `seq` is one higher and the signature is valid. `node tools/effects/pull.mjs --check` still reads the live list.
- [ ] Commit.

## Task 2: The Library page "Default in app"

- [ ] Move the ordered list out of `Categories.tsx` so both pages use it: drag or arrow keys on desktop, up and down buttons on a phone.
- [ ] `/admin/library/defaults`: the ordered defaults on the left; on the right all effects as cards with a search box. A press adds or removes one, with Undo. The data comes from `useAdminCategories`, which already lists published and built-in effects.
- [ ] Water filling and Danger siren cannot be removed: the page says "New alerts start with this effect."
- [ ] Changes save together one second after the last one, as the category order does, so several presses sign the list once. A failed save goes back and says why.
- [ ] One line on the page: "Phones get these the next time the app is opened online."
- [ ] The Unpublish question says so when the effect is a default.
- [ ] **Check** at 1280 and 375 px: add, remove, undo, reorder by mouse, keyboard and phone buttons; a stopped server; two windows. `npx tsc -p web` and `node web/build.mjs` pass.
- [ ] Commit.

## Task 3: The app reads the list and replaces effects safely

- [ ] `Catalog.open` also reads `defaults` (`List<String>?`, null when the field is missing, ids checked with `ID`, 30 at most) and the ids of everything published. The second is needed because `published` leaves out what is not newer than the built-in version.
- [ ] `install` gets `auto: Boolean`. When true it puts an empty file `auto` in the effect's folder, and an update keeps the mark. `Effects.read` turns it into `ScreenEffect.auto`. A press on Download or Update never adds it.
- [ ] `install` keeps the replaced version in `<id>/previous/`, only one deep.
- [ ] `Effects.reload` first repairs a stop halfway: when `.old` exists and its effect's folder does not, `.old` moves back.
- [ ] `EffectView.build` tries the wanted version, then `previous`, then the built-in one.
- [ ] **Check:** the debug build and lint pass. On the emulator: a normal download and update still work; with a broken shader put into an installed effect's folder, the alarm plays the version before; with `.old` left behind by hand, the effect is back after a start.
- [ ] Commit.

## Task 4: The app gets defaults by itself

- [ ] `Catalog.fetchDefaults(context)`, started in `MainActivity.onStart` after `refresh`:

```kotlin
/** Gets the default effects that are missing here, or newer online. One that fails is tried again at the next start. */
fun fetchDefaults(context: Context) {
    val wanted = defaults ?: return
    for (id in wanted) {
        val entry = published.firstOrNull { it.id == id } ?: continue
        val have = Effects.all.firstOrNull { it.shader == id }
        if (have != null && !entry.newerThan(have)) continue
        if (Store(context).runtime.active != null) return      // never while an alarm rings
        install(context, entry, auto = have == null)
    }
}
```

- [ ] `newerThan` is the rule `updates` already has, moved to one place. Only one fetch runs at a time.
- [ ] `install` downloads first and checks for a ringing alarm once more just before it replaces the files, when it was not asked for by a press.
- [ ] `updates` leaves out defaults while a fetch runs, so the Update bar does not flash. A default that failed shows there afterwards, as a way to retry.
- [ ] Under "All": defaults first, in the Studio's order, then the rest as now.
- [ ] The Effects tab hides an effect on this phone only when the list has `defaults` and the effect is not one of them, not published, not used by an alert, and is built in or marked `auto`.
- [ ] `recommended` does not count an `auto` download as interest.
- [ ] **Check** on the emulator (always `-read-only -no-snapshot`), with a debug build using `-PcatalogUrl=http://10.0.2.2:5180` and the throwaway public key in `Catalog.kt` (**never committed**):

| Case | Expected |
|---|---|
| Fresh install, no connection | 12 effects, alarms work |
| Then online | Missing defaults arrive by themselves, in the Studio's order |
| New version of a built-in effect an alert uses | The alert uses it, with the person's speed and controls |
| New version while a test alarm rings | Nothing changes until the next start |
| Connection stops halfway | What arrived works; the rest comes at the next start |
| A default is removed, then unpublished | Decision 4 |
| A list without `defaults` | Exactly today's behaviour |
| Version 0.1.30 with the new list | Works as before |

- [ ] Commit, after `git diff` shows the public key unchanged.

## Task 5: Words

- [ ] `docs/privacy-policy.md`: the app fetches the list when it opens and when the Effects tab is shown, and downloads the default effects and their updates by itself. What is sent does not change.
- [ ] `effects/README.md` and `web/README.md`: what "Default in app" does, and that `pull.mjs` before a release keeps the safety copy fresh.
- [ ] Read the whole diff once, then commit.

## Going live

1. Merge. The Studio deploy adds the table first, because `web/schema.sql` changed. Apps in use notice nothing.
2. Open Library > Default in app and make one change. The live list has no `defaults` until something signs it again.
3. Run `node tools/effects/pull.mjs`, merge the result, and tag the next app version for internal testing.
4. On a real phone: open the app, then publish a small change to one default and open the app again.

**To stop it:** remove effects from the list in the Studio. Phones stop fetching them at the next start; no app release is needed.

## Left out

- Choosing which effect a new alert starts with. It stays Water filling and Danger siren.
- Updating in the background without opening the app.
- Making the built-in 12 follow the Studio's list at each release.
- The Mac app.
