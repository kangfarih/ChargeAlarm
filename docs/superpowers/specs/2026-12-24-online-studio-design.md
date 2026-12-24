# Online Studio: design

Date: 2026-12-24. Status: waiting for approval.

## Why
The Studio should be online, with accounts. Anyone can discover published effects. People who
sign in can make effects and submit them. Only the admin approves and publishes. The Android app
downloads and installs what is published.

## Who can do what (checked on the server for every request)
| | Visitor | Signed in | Admin |
|---|---|---|---|
| Discover and play published effects | yes | yes | yes |
| Create and edit own drafts | | yes | yes |
| Submit for review, withdraw own submission | | yes | yes |
| Report a published effect | | yes | yes |
| See all submissions, approve or reject | | | yes |
| Publish, unpublish, block a person | | | yes |

## The life of an effect
`draft` -> `submitted` -> `published`, or `rejected` with a note, which can be edited and submitted again.
- A submission is a frozen copy: editing the draft afterwards does not change what the admin reviews.
- Approving publishes at once.
- A change to a published effect goes through review again. The published version stays up meanwhile.
- Unpublishing removes it from the site and the list. Phones that installed it keep it.

## Not in this stage
Payments, Mac downloads, other sign-in providers than GitHub, showing authors inside the app.

## Approaches
- **A. Vercel publishes (chosen).** The server signs and publishes when the admin approves.
- B. The Studio commits to GitHub and a GitHub job publishes. Slow, and awkward for other people's submissions.
- C. Edit online, publish from the Mac. Does not give online approval.

## Pages, on https://battery-alarm-studio-effects.vercel.app
| Address | What it is |
|---|---|
| `/` | Discover: published effects, filtered by category; opening one plays it |
| `/studio` | the editor and "My effects" with their status; needs sign-in |
| `/admin` | the review queue, published effects, reports, blocked people; admin only |
| `/terms`, `/privacy` | rules for submitting, and what is stored |
| `/catalog.json`, `/catalog.sig`, `/fx/*`, `/thumb/*` | what the app downloads, same paths as today, so 0.1.18 needs no update |

Same Vercel project, deployed with the Vercel CLI. GitHub stays disconnected from it.

## Sign-in
- GitHub sign-in, public profile only. The callback is `/api/auth/callback`.
- The admin is one GitHub numeric user ID in the `ADMIN_GITHUB_ID` setting, not something stored in the database.
- The session is a signed cookie (HttpOnly, Secure, SameSite=Lax) for 7 days. Changes also check the
  request's Origin. Sign-in uses a one-time `state` value.
- A blocked person can still discover, but cannot save or submit.

## Storage: one Postgres database (Neon, through Vercel)
- People: GitHub ID, username, blocked or not, when they accepted the terms.
- Drafts and submissions: owner, manifest, source GLSL, status, note.
- Published versions: assembled GLSL and picture (both small), never changed once written.
- The signed list and its signature, in one row, with `seq`.
- Reports.
One database means approving happens in one transaction: it either publishes completely or not at all.

## Approving and publishing
1. The admin opens a submission. It does not run until Play is pressed, because a bad shader can hang a tab.
2. On Approve, the admin's browser compiles it and draws the picture. A picture from the submitter is never used.
3. The server checks the manifest rules (same as `load.mjs`), sizes (under 1 MB each, the app's limit),
   and that the submission has not changed since it was opened.
4. It picks a version higher than any published, retired or built-in one, raises `seq`, signs the list and saves.
The app picks it up the next time it loads the list. The Metal check is dropped: only Android downloads effects.

## Limits for submitters
- The server makes the ID from the title. Nobody can take the ID of a built-in effect or of someone else's.
  Only the admin can publish an update to a built-in effect.
- At most 5 waiting submissions and 50 drafts per person; GLSL up to 50 KB.
- Textures: only the ones already inside the app.
- Before the first submission they accept the terms: it is their own work, and the app may distribute it for free.

## The switch
- The four published effects move into the database, keeping `seq`, `retired` and their source, so phones accept the list.
- From then on the database is the only record. The local Publish, Unpublish and Deploy buttons and
  commands are removed, because two publishers would break `seq`.
- The local Studio stays for effects built into the apps.
- `node tools/effects/pull.mjs` copies published effects into the repo as a backup and for the Mac later.
- `catalog/site/` leaves the repo once the move is verified.

## Secrets (the owner enters these in Vercel; never in the repo or the chat)
`EFFECTS_SIGNING_KEY` (the existing key), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`.
The database address is set by the Neon connection.

## Build order (each step works on its own)
1. Database, sign-in, Discover, and the app's download paths, with the four effects moved.
2. The online editor, and admin publishing.
3. Submissions, review queue, terms, reports and blocking.

## Before the Android app that shows other people's effects goes public
- Google Play's rules on user content ask for terms, moderation, and reporting and blocking. An in-app
  Report action needs a new app version.
- Google's answer on downloaded shaders is still needed.
- The privacy policy has to cover accounts, and people need a way to have their account deleted.

## Risks
- Whoever takes over the Vercel account or the admin's GitHub account can push effects to phones. They cannot
  run Android code, but could show something unwanted or freeze the screen. Use two-factor sign-in on both.
- Approval depends on the admin looking: an effect fine on a computer can be slow on a cheap phone.
- Vercel's free plan is for non-commercial use, so selling effects needs a paid one. The free limits of the
  database are not checked here.

## Done when
- A visitor can discover and play effects but every change is refused.
- Someone signed in can submit, and cannot see others' drafts, approve or publish.
- The admin approves a submission, and a phone on 0.1.18 downloads, uses and rings with it.
- The four current effects keep working across the switch.

No test files. Checked on this Mac with a throwaway key, a local database and stand-in accounts for each role,
then on the emulator, before going live.
