# Studio revamp: design

Date: 2026-12-29. Status: approved 2026-12-29.

## Why
The site has the right features, but several journeys break or run into dead ends, and the pages are slow and cramped on a
phone. My reading of its purpose: first, get people to use effects in the app; second, let people make effects; third, let
the admin keep up from anywhere.

**It works when** a visitor can go from an effect to using it on their phone, a new maker can submit without losing work,
and the admin can clear the queue on a phone.

## Limits
- Website and its server only. No Android or Mac release is needed.
- The addresses the Android app downloads from, and the signed list, do not change.
- The React app and database stay. The look changes to the simpler one below. No new libraries, and no new database tables or columns.
- No new test files. Each part is checked with the type check, the build, the existing tests, and a walk through the
  pages on a throwaway local database, never the production one.

## Approaches
- **A. Improve the current site part by part (chosen).** Each part can go live alone, and the repairs reach people first.
  The shared look and sizes arrive with part 2, and the other pages follow in their own parts.
- B. Rebuild all pages, then switch over. More freedom, but the submission crash stays until the end, and working parts
  (player, editor, review rules) are put at risk.
- C. Repairs and polish only. Quickest, but leaves the dead ends: no way from an effect to the app, and no phone review.

## Look and sizes
Mockups: the "Simpler" page of https://claude.ai/artifact/W54mhmJ58Eqnp37JJw3eVK (private to the owner).

- Near-black neutral background, white main button, and mint only for good news and sliders. The effects bring the colour.
- **Fewest actions first.** Where the screen has room, a list and its preview share one page, so looking at the next item is
  one click with nothing to open or close.
- One main button per screen. Rare actions go in a "More" menu. Space separates things, not boxes and borders.
- One set of sizes replaces the many in use now (controls alone have six heights, from 32 to 48 px):

| Component | Now | Desktop | Phone |
|---|---|---|---|
| Normal button, icon button, tab | 44 (tabs 40, small 36) | 36 | 44 |
| Main button on an effect or review | 44 | 40 | 48 |
| Text field | 46 | 36 | 44 |
| Top bar | 72 | 60 | 64, plus a bar at the bottom |
| Page title | 26 to 35 | 28 | 26 |
| Body text / small text | 16 / 12 to 14 | 15 / 14 | 16 / 14 |
| Effect picture corners | 20 | 16 | 16 |
| Pictures in a row | 5 (151 px wide), 2 on a phone | 5 (158 px wide) beside a preview, 6 (187 px) without | 2 |

- Nothing to tap on a phone is under 44 px. Text is at least 14 px, except code and the
  12 px labels in the bottom bar.

## Part 1. Repairs
1. **Submitting for the first time works.** Dialogs are drawn inside the router, so the terms link no longer crashes the
   page. A crash in any dialog shows the normal "This page stopped working" screen instead of a blank page.
2. **Unsaved work is never dropped silently.** Leaving the editor by a menu link, Back or Sign out asks first, in Build
   and in the admin's editor.
3. **Guests can be blocked and unblocked.** The server accepts their negative numbers.
4. **Review opens on a phone.** Until part 4 is built, tapping a waiting effect on a narrow screen opens its review page,
   and tapping a saved draft opens its preview and actions.

## Part 2. Discover
- The page is a title, one row of categories with the sort at its end, and pictures with names. Search is an icon that opens
  a field. On a phone, the sort sits inside search.
- The maker's name moves from the cards to the preview. The likes show in both, so nobody has to open an effect to see them.
- **On desktop the preview stays beside the list,** as now. The first effect plays at once; clicking another plays it there,
  with its actions below, and the address changes as now. The preview stays in view while the list scrolls. A Full screen
  button shows it large.
- **On a phone** tapping opens the effect full screen, with the rest of the list as a strip of small pictures under it. Tap
  one, or swipe, to change effect without going back.
- "Make your own" leaves the page. Build is in the menu, and in the bottom bar on a phone. Guide moves to the account menu on
  a phone.
- The effect in the preview, or opened on a phone, has these actions:
  - **Use in the app** (main). Explains: open Battery Alarm, go to Effects, tap the effect's category, then its name. Below it,
    a link to Google Play for people without the app. The app has no search, so the category is always named.
  - **Share.** The phone's share sheet where there is one; otherwise it copies the link and says so.
  - **Remix**, only where allowed (below). Opens Build with a copy.
  - **Report**, less prominent; on a phone it is in the More menu.
- **Remix is offered on the app's built-in effects and on your own.** The terms let Battery Alarm show an author's effect;
  they do not let other people copy it. Remixing everyone's effects would need new terms and each author's consent, so it is
  left out.
- Someone signed out who presses Remix chooses guest or GitHub first, then lands in the copy they asked for.

## Part 3. Build
- **Your effects:** on desktop the list has the same preview beside it, starting with the one edited last, with Edit, Submit
  and More under it. Each card also has a pencil, so the editor stays one click away; an effect waiting for review has none.
  On a phone, tapping a card opens the editor, which has the preview at the top.
- **Starting:** on a phone, swipe through the starting effects as they play; on desktop, pick from pictures. Then "Start with
  this" or "Start empty". Only then is a name asked for.
- **Addresses:** each draft opens at `/studio/<id>`, so Back, reload and bookmarks work. Signing in returns to the same
  address. An address that is not yours says so and links to your effects.
- **Saving by itself:** a named effect is saved when it is created, then about 2 seconds after typing stops. The status line
  reads "Saving", "Saved" or "Not saved: <reason>". Code that does not run is still saved; a broken control line cannot be,
  because the server refuses it, so it stays "Not saved" and leaving asks first.
- **History stays useful.** It keeps 30 saves, which autosave would use up in minutes. So a copy is kept only when
  someone starts editing again, at most every 10 minutes while they edit, and when they press **Save version** (in the More
  menu) or Submit.
- **If the same draft changed elsewhere,** autosave stops, the text stays on screen, and the person can copy it or reload.
- **While waiting for review** the effect is read-only for its author, with Withdraw as the way to change it, as the server
  requires now. The admin's own effects autosave too; the admin's edits to other people's work keep an explicit Save.
- **On a phone:** a small preview stays at the top, with Code and Controls directly below. Tapping it makes it full screen.
  Preview settings (alert, where it plays, detail, background) move into one Preview settings panel on every screen size.
- The name is edited in the top row. Category, History and Delete are in the More menu; Submit asks for the category if none
  is set. Search, filters and sort appear from 9 effects up.
- "Changes asked" shows the admin's note on the card and at the top of the editor.

## Part 4. Admin
| Group | Holds |
|---|---|
| Review (opens first) | Waiting effects, Reports |
| Library | Published, Saved drafts, Categories |
| People | Blocked people |

- Each waiting effect has its own address and one screen: preview, code or changes, notes, then **Approve** and **Reject**
  fixed at the bottom on a phone. On desktop the waiting list stays beside it. Reject asks for its note at that moment. After a decision the next waiting effect opens;
  after the last, "Nothing is waiting".
- Nothing plays until Play is pressed, and Approve still needs it to have run: a bad effect can freeze the page.
- Block, Edit the code and Time it move into a "More" menu.
- Each group loads on its own, so one failure no longer hides the whole page. Old `/admin?tab=` links still work.
- On a phone, categories can be sorted with up and down buttons, since dragging does not work by touch.

## Part 5. Polish and speed
- **Account menu:** name, Guest label, Sign in with GitHub for guests, Get the app, Terms, Privacy, Sign out (Leave guest
  account for guests), Delete my account. On a phone it also holds Guide. The privacy page, which says where Delete is,
  changes with it.
- **Visual fixes:** the glow around previews goes, preview choices fit their panel, and filter rows wrap on
  desktop and fade at the edge on a phone to show there is more.
- **Guide:** a quick start and a contents list at the top. Repository file names move out of the main text. It is still
  one source, `docs/shader-format.md`, which AI agents read too, so none of its rules are removed.
- **Speed:** answers already held by Vercel's cache came back in under 0.2 seconds; the one uncached visit I timed took
  about 7.5. So the work is to miss that cache less often:
  - The Discover list may be shown slightly old while a fresh copy is fetched behind it. Publishing still clears it at once.
  - Pictures of published versions never change, so they stay cached until that effect is unpublished, instead of all being
    cleared at every publish.
  - The first row of pictures loads first, and each card shows a soft colour until its picture arrives.
  - **Target:** the first pictures within 2 seconds on a normal connection when the list is cached.

## Not in this work
Opening an effect directly in the app, liking from the website, public maker pages, remixing other people's effects, a
light theme, and new sign-in providers.

## Order
Five separate changes in the order above, each reviewed and merged by the owner before it goes live.

## Left to the builder
Exact spacing and wording within these rules, how the code is split up, and the cache settings that meet the target.
