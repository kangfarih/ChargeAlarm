# Likes

People like effects in the Android app. The number of likes also shows on the Studio's Discover page.

## How one like for each phone is kept

- The database has one row for each effect and device, so a second like from the same phone changes nothing.
- The device is a scrambled form (SHA-256) of the Android ID. It stays the same when the app is reinstalled. A factory reset can change it.
- Each like carries a token from Google (Play Integrity) made for exactly that effect and device. The server has Google read it, and
  accepts only the app as published on Play, installed from Play, on a phone Google recognizes, less than 10 minutes ago.
- One connection can send at most about 60 likes in 10 minutes.

Not covered: someone who resets a real phone again and again, and phones without Google Play, which cannot like.
If Google cannot be reached or its daily limit (10,000 by default) is used up, no likes are saved until it works again.

## Set it up once

Likes are off until this is done: the app shows the numbers but no button.

1. Play Console, the app, **Protected with Play → Play Integrity API → Get started → Link Cloud project**. Pick the project, or make one.
   From then on there must always be at least one linked project.
2. On the same page, under **Responses**, check that App licensing, Application integrity and Device integrity are on, and switch on
   **Recent device activity** (optional; it helps against flooding).
3. In Google Cloud Console, in that project: **IAM & Admin → Service accounts → Create**, for example `likes`. It needs no access to
   Play Console. Then **Keys → Add key → JSON**. This file is a secret: never put it in the repository.
4. In Vercel, project `battery-alarm-studio-effects`: **Settings → Environment Variables**, name `PLAY_INTEGRITY_KEY`, value the whole
   content of that file, Production only, marked Sensitive. Then delete the file, and deploy the Studio again.
5. Put the project's **number** (Google Cloud Console, Dashboard; it is not a secret) in `PLAY_PROJECT` in `android/app/build.gradle.kts`, and release the app.
6. Add the database table by running `web/import.mjs` again. It only adds what is missing.

Before the public release, update **Data safety** in Play Console: see [play-store.md](play-store.md).

To test it for real, install the release from Play's internal testing: a build from Android Studio or an emulator gets no valid token.
