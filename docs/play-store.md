# Publishing the Android app on Google Play

Package ID: `com.farih.chargealarm`. Store title: **Charge Alarm: Battery Alert**.

## 1. Before anything else

- Try the app on a real phone, including one overnight charge and one low-battery alert.
- Commit and push `android/`, `shared/` and `.github/`; the GitHub Action builds from GitHub.

## 2. Create the upload key (once)

Run this yourself and choose a password when asked:

```bash
"/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" -genkeypair -v -keystore ~/chargealarm-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Back up the file and the password somewhere safe. Never put either in the repository.

## 3. Give GitHub the key

```bash
base64 -i ~/chargealarm-upload.jks | gh secret set KEYSTORE_BASE64 -R kangfarih/ChargeAlarm
```

```bash
gh secret set KEYSTORE_PASSWORD -R kangfarih/ChargeAlarm
```

## 4. Build the first bundle

```bash
git tag android-v0.1.0
```

```bash
git push origin android-v0.1.0
```

Open the run under **Actions** on GitHub and download the `chargealarm-0.1.0` artifact. Unzip it to get `app-release.aab`.

## 5. Create the app in Play Console

1. **Create app**: name "Charge Alarm: Battery Alert", App, Free.
2. **Test and release → Internal testing → Create new release**, upload the `.aab`, keep Play App Signing on, and roll it out to yourself. The first upload must be by hand.

## 6. Fill in the store listing

| Item | Requirement |
|---|---|
| Short description | Up to 80 characters |
| Full description | Up to 4000 characters |
| App icon | 512 × 512 PNG |
| Feature graphic | 1024 × 500 |
| Phone screenshots | At least 2 |
| Category | Tools |
| Privacy policy | A public link, for example to [privacy-policy.md](privacy-policy.md) on GitHub |

Short description idea: `Alarm when your battery is charged or low, with full-screen effects.`

## 7. Complete "App content"

- **Data safety:** without likes, no data is collected. With [likes](likes.md) on, declare as collected, not shared, encrypted in transit and optional: *Device or other IDs* (purpose: fraud prevention and security, app functionality) and *App activity → Other user-generated content or other actions* (the like; app functionality). Check the form's current wording when you fill it in.
- **Ads:** none. **Content rating** and **target audience:** answer the questionnaires.
- **Foreground service (special use):** "Watches the battery level while the app is closed, so it can ring at the level the user chose." Attach a short video: set a level, close the app, plug in, the alarm rings.
- **Full-screen intent:** alarm use. "The user sets a battery alarm that must show on a locked phone."

Google may decide a battery alarm does not count as an alarm app. The app does not use `USE_EXACT_ALARM` (Play allows it only for alarm clock and calendar apps), so on Android 13 and later snooze and repeat may run late. If full-screen intent is rejected, users can still allow it in the phone's settings, and the app already warns them.

## 8. Test, then go public

Personal developer accounts created after 13 November 2023 need a **closed test with at least 12 testers opted in for 14 days in a row** before they can apply for production. Play Console shows this on the dashboard if it applies to you.

## 9. Automatic uploads

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Play Android Developer API**.
2. Create a **service account** and download a JSON key for it.
3. In Play Console → **Users and permissions**, invite the service account's email with release permission for this app only.
4. Add the key to GitHub, then delete the downloaded file:

```bash
gh secret set PLAY_SERVICE_ACCOUNT_JSON -R kangfarih/ChargeAlarm < ~/Downloads/chargealarm-service-account.json
```

From then on, each `android-vX.Y.Z` tag uploads to internal testing as a **draft** that you roll out in Play Console. After the app has been published once, this makes uploads roll out to testers by themselves:

```bash
gh variable set PLAY_STATUS -b completed -R kangfarih/ChargeAlarm
```

Use a new, higher version for every tag. Google rejects a version it has already received.
