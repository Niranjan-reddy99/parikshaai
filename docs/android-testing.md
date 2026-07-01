# ParikshaGPT Android testing

## Build and open

```bash
npm run android:debug
npm run android:open
```

The debug APK is generated at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

The Android package ID is `in.parikshagpt.app`. Capacitor bundles the student
frontend from `dist` and production builds call `https://api.parikshagpt.in`.

## Firebase Android registration (required for native Google sign-in)

1. Open Firebase Console > Project settings > Your apps.
2. Add an Android app with package name `in.parikshagpt.app`.
3. Generate the local debug certificate fingerprints:

   ```bash
   keytool -list -v -alias androiddebugkey \
     -keystore "$HOME/.android/debug.keystore" \
     -storepass android -keypass android
   ```

4. Add both SHA-1 and SHA-256 to the Firebase Android app.
5. Download `google-services.json` into `android/app/google-services.json`.
6. Do not commit `google-services.json` until its contents and API restrictions
   have been reviewed.

Browser `signInWithPopup` is not the final Android authentication solution.
Replace it with native Google sign-in after the Firebase Android app is
registered.

## Page-by-page device checklist

- Landing: safe areas, scrolling offer, theme, pricing and footer links.
- Authentication: Google account selection, cancellation, retry and logout.
- Onboarding: target commission selection and all slide sizes.
- Home: daily goal, commission cards and quick practice.
- Commission: search, locked/free years and paper selection.
- Exam detail: subject breakdown, paper/shift selector and loading failures.
- Practice: options, answer reveal, explanation, bookmark and question report.
- Exam mode: timer, palette, Android back action, submission and resume safety.
- Results: score, subject rows, explanation review and reattempt.
- Question bank: filters, topic navigation, pagination and empty states.
- Progress: charts, history and weak-area recommendations.
- Bookmarks and profile: persistence, premium status and sign out.
- Premium: entitlement display. Do not ship Razorpay as the Android digital
  subscription checkout without completing Google Play billing compliance.
- Offline/poor network: actionable retry state instead of endless skeletons.
- System UI: status bar, navigation bar, keyboard, rotation and dark mode.

Test on at least one small phone, one modern Pixel-sized phone, and one real
Android device before generating a release bundle.
