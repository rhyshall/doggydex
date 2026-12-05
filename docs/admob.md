# DoggyDex Android interstitial advertisements

Ads are eligible after two completed, non-guided quizzes and at least five minutes since the last ad. They can display only after the player presses a Game Over navigation button and all rewards, tutorials, tier celebrations, and endgame checks have settled. An unavailable, expired, or ineligible ad never holds navigation waiting for inventory. The `production`, `closed-testing`, and `public-production` profiles use the production AdMob unit. Development, preview, and internal-testing continue to use demo ads.

## Compatibility and configuration

The project uses Expo SDK 54.0.37, React Native 0.81.5, React 19.1, New Architecture, Kotlin 2.1.20, Android min SDK 24 and compile/target SDK 36. `react-native-google-mobile-ads` is pinned to 15.8.3, including Google Mobile Ads Android 24.6.0 and UMP 3.2.0. It supplies an Expo config plugin and native New Architecture codegen. No Expo, React Native, or Kotlin upgrade was introduced.

`app.json` configures the Android App ID `ca-app-pub-2793506382927183~8780828862` and delayed app measurement initialization. The Android package remains `com.rhys_hall.dogquiz`. iOS has Google's sample App ID solely to keep native plugin configuration valid; this feature is Android-only. A separate iOS production configuration and privacy review would be required to enable iOS ads.

The official Android test interstitial unit is `ca-app-pub-3940256099942544/1033173712`. The production unit `ca-app-pub-2793506382927183/6154665522` is stored separately. Google recommends demo units for safe development and testing. [Google test ads](https://developers.google.com/admob/android/test-ads)

`app.config.js` permits live inventory only with `EAS_BUILD_PROFILE=production`, `closed-testing`, or `public-production` and `DOGGYDEX_PUBLIC_ADS_APPROVED=true`; development JS always uses demo inventory. The production profile sets this flag; public-production inherits it. Closed-testing also explicitly sets it and uses the production EAS environment. Other profiles remain on demo inventory even when the flag is present. EAS profiles do not detect the Play track: the ad mode is fixed when the artifact is built.

Register devices used to test ad interactions under AdMob > Settings > Test devices before testing this build. Registered devices receive test ads from the real ad unit. Closed Play testing does not establish AdMob readiness: account approval, app verification, privacy messages, and serving limits still control delivery. See [Google test devices](https://developers.google.com/admob/android/test-ads) and [app readiness](https://support.google.com/admob/answer/10564477).

## Lifecycle and state

- The device-local AsyncStorage key `doggydex:interstitial:v1` persists completed count, last served count, last display reservation time, and the most recent 128 run IDs for deduplication. It is independent of accounts and gameplay progress. Abandonment and guided tutorials do not increment it. Reinstalling or clearing app storage resets it.
- After a successful display, two more completions are required. If inventory or cooldown prevents display, eligibility carries forward to the next safe results transition; there is no burst of catch-up ads.
- Storage failures fail closed. A durable reservation precedes native display so process death cannot reset the cooldown. A show failure before opening restores eligibility. A process killed between reservation and native display conservatively consumes the opportunity.
- At most one ad is loaded or displayed. Loaded ads expire after 55 minutes. Errors and dismissal remove ad listeners. Later safe results visits retry loading; there is no foreground-triggered display or deferred display after leaving results.
- Backgrounding cancels pending unsafe presentation and delays completion/navigation until active. The single app-lifetime AppState listener remains alive across quiz route changes so an open ad keeps music suppressed until it closes.
- Independent audio suppression pauses existing music players without seeking, replacing them, or changing playback intent/preferences. Foreground and login suppression remain independent. The original navigation handler selects lobby or quiz music after dismissal.

## Consent and privacy

At app startup, AdConsentProvider refreshes UMP consent information. Required forms are presented on ordinary menu/auth screens, or deferred to settled results if startup enters gameplay. Successful gathering is shared for the JS session; failed/deferred gathering retries at the next safe opportunity. A failed consent refresh disables inventory until a successful retry; a previous account's cached SDK permission is not reused. No app-owned cached consent grants permission. Startup never loads or shows an interstitial; settled results preload and results navigation retain their existing guards. Consent refusal is handled by UMP's permitted serving modes, not interpreted as permission for personalized ads.

Settings includes Privacy & Advertising > Manage Ad Consent only when UMP reports that privacy options are REQUIRED. The button uses showPrivacyOptionsForm, invalidates loaded inventory before changes, and rereads SDK permission after dismissal or failure. The requirement and busy state update reactively; duplicate forms are blocked.

In AdMob, publish applicable European regulations and US state privacy messages for the configured App ID, link the public privacy policy, and verify withdrawal and refusal on test devices. UMP message configuration is an account-side step, not part of a source build. [Google UMP setup](https://developers.google.com/admob/android/privacy)

The intended audience is **13+**, excluding under-13s from intended marketing and Play Console targeting. Authentication precedes account age verification; gameplay providers and ads remain unmounted until Firebase confirms eligibility. The server checks the date transiently and stores only eligibility, age category, timestamp and version in `ageEligibility/{uid}`. Verified accounts skip subsequent DOB entry across devices and reinstalls. Missing records require one check without resetting profiles. No 24-hour restriction remains. Unknown/unverified accounts cannot request ads. Teens can receive restricted non-personalized ads only with fresh server-controlled regional permission, TFUA on UMP and ad requests, G-rated content and current SDK permission. No adult UMP form is shown to teens. Adults retain consent-managed standard ads. Account changes invalidate loaded inventory and consent authorization. See [teen advertising](teen-advertising.md) for the Canada/US subdivision configuration, signed region service, optional teen choice and deployment. See [age verification](age-verification.md) for privacy assumptions, security boundaries, rollout and tests.

## Play Console and AdMob release declarations

Before a public release, the release owner must:

1. Declare **Contains ads** in Play Console and complete the Advertising ID declaration consistent with the merged release manifest. The SDK can contribute `com.google.android.gms.permission.AD_ID`; inspect the final AAB rather than assuming the source manifest is exhaustive.
2. Update Data safety for ad SDK collection/sharing: approximate location derived from IP, app interactions, diagnostics/performance information, and device/other identifiers. Review the applicable advertising, analytics, and fraud-prevention purposes, encryption, retention/deletion, and optional/required collection answers against actual consent behavior and the rest of DoggyDex's Firebase services. The SDK guide does not supply a complete app-wide declaration. [Google SDK data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)
3. Publish the updated privacy policy at the store listing and AdMob message URLs. The in-app policy now describes advertising, Google data practices, local frequency storage, and consent choices. Declare the intended 13+ audience in Play Console, reconcile store marketing, and verify age screening, teen protections, live deletion behavior, and retention practices before publishing.
4. Confirm AdMob app ownership/readiness, link the correct Play package, complete app verification/app-ads.txt requirements shown in the account, configure ad blocking/content controls, and publish the applicable privacy messages.
5. Validate natural transition placement, dismissal, consent, and age-audience handling on physical devices. Do not click live ads. No AdMob or Play Console declarations were submitted by this code change.

## Build and safe testing

The native dependency requires a new development client/APK/AAB. An OTA JavaScript update alone is insufficient. The generated `/android` and `/ios` folders are excluded by `.easignore`; EAS runs prebuild from the config plugin.

```sh
npm ci
eas build --platform android --profile development
# Install the new development client, then:
npx expo start --dev-client
# Standalone APK for device tests:
eas build --platform android --profile internal-testing
# AAB for a closed Play test using the real AdMob unit:
eas build --platform android --profile closed-testing
```

Development and internal-testing use official demo inventory. Production, closed-testing, and public-production use the real AdMob unit; install a newly built AAB through Play to receive this change. Existing installed builds do not change automatically. Run the checklist below with demo builds or registered AdMob test devices. The live-ad flag is already configured for these release profiles.

Device checklist:

1. Use an account past onboarding. Complete one quiz, then restart the app. Confirm no ad appears. Abandon another quiz and confirm it contributes nothing.
2. Complete the second quiz, review every reward, and allow the test ad to preload. Confirm that merely waiting on Game Over never shows an interstitial. Press Play Again or DoggyDex; verify one test-labelled ad, then the original destination. Rapid repeated taps must not cause a second ad or duplicate navigation.
3. Complete two more quizzes within five minutes: no ad. After five minutes, use the next eligible results transition: one ad. Do not shorten the production cooldown for manual testing.
4. Try offline/no-fill, storage errors in automated tests, and quick navigation before load/consent finishes. Navigation must proceed without waiting for ad inventory, and no late ad/form may appear on the destination.
5. Trigger XP, coat/breed, rank, level, and tier/endgame celebrations. Ads must never interrupt them. Verify login, onboarding, and active quizzes remain ad-free.
6. Background before a tap and while the ad is open, follow the ad's test link, return, and dismiss. Verify correct music resumes once without seeking/restarting and navigation occurs once. Repeat with music disabled.
7. Test required and non-required consent regions, refusal, withdrawal, and UMP failure. For simulated geography, use a disposable development client and Google UMP test-device identifiers/debug geography (see the UMP guide); these settings are intentionally absent from shipped configuration. Never call `AdsConsent.reset()` for production users. Only reset the ad-specific AsyncStorage key on disposable test installations if a fresh counter is needed; do not clear quiz/progression records.

Automated checks:

```sh
node scripts/test-interstitial-ads.cjs
node scripts/test-admob-consent.cjs
node scripts/test-game-over-music.cjs
node scripts/test-quiz-reward-presentation.cjs
npx eslint app/quiz.js lib/audio-manager.js lib/interstitial-ads.js lib/interstitial-controller.js hooks/use-interstitial-transition.js components/ad-privacy-options.jsx app/settings.jsx app/privacy-policy.jsx app.config.js
npx expo config --type introspect
```

The automated checks cover count/cooldown persistence, duplicate presentation, safe-state rechecks, expired inventory, load/show/storage failures, consent order/failure, test-ID selection, profile gates, and independent audio suppression. Expo introspection verifies the App ID and delayed measurement metadata. AdMob New Architecture codegen, Kotlin compilation, and Java compilation passed against the local Android project. The Android Metro export also completed successfully (2,721 modules). Device ad rendering and Play delivery still require a rebuilt client. Local Windows prebuild encountered `EBUSY` copying the existing splash drawable to `splashscreen_logo.xml`; this is outside the ad plugin and should be resolved before relying on a local full build.

## Diagnosing missing test ads

On test builds, open **Settings > Ad test status** after completing a quiz and
reviewing its rewards. The status reports native-module availability, the most
recent consent/SDK/ad event or error, completed count, remaining cooldown, loaded
inventory, and any results eligibility blockers. This is a diagnostic entry, not
a privacy-options entry point, and is hidden in live-ad builds.

Diagnostics v3 separates UMP state and consent errors, Mobile Ads initialization
errors, ad load/show errors, and inventory availability. A consent error alongside
“SDK permits ad requests” means UMP still authorized requests after that error;
it does not mean the app bypassed consent. The native UMP form, region-specific
requirement and rendered test inventory still need verification on a device.

A consent form can background the app temporarily. Preparation now follows the
latest valid results-screen lifecycle callback when the player returns, rather
than abandoning loading because the original callback was invalidated. It still
cancels when the player leaves results and never displays an ad automatically.

## Missing native module in development clients

A missing `RNGoogleMobileAdsModule` means the running binary does not contain
the native SDK. Installing the npm dependency or refreshing JavaScript cannot
add it to an existing client. Expo Go does not contain this module.

The adapter checks Android/Expo Go support and uses the non-throwing
`TurboModuleRegistry.get` for every module eagerly imported by the pinned SDK
before requiring its entry point. Unsupported binaries are cached as unavailable.
A catch around the package import alone is insufficient: Metro's guarded module
loader can report the missing module as a fatal error first. Quiz completion
bookkeeping is independent of SDK imports, and an optional ad error cannot block
results navigation. The two-completion threshold and five-minute cooldown remain
unchanged, including when quizzes are completed in unsupported clients.

From the repository root in PowerShell, build a replacement Android client:

```powershell
npx.cmd eas-cli@latest build --platform android --profile development
```

Install the APK from the completed EAS build onto the device, open that new client,
then start Metro:

```powershell
npx.cmd expo start --dev-client --clear
```

The current development profile uses Google's official test interstitial unit.
Until the new client is installed, the app runs with interstitials disabled. To
check the Expo Go fallback separately, use `npx.cmd expo start --go --clear`.
iOS and web continue to skip ads because this integration is Android-only.

## Changed files

| Files | Purpose |
| --- | --- |
| `package.json`, `package-lock.json` | Pin the native ads dependency and lock its transitive dependencies. |
| `app.json`, `app.config.js`, `eas.json` | App ID plugin, delayed measurement, safe build gates, closed-testing and public-production profiles. |
| `lib/interstitial-controller.js` | Persistent frequency and native ad lifecycle controller. |
| `lib/interstitial-ads.js` | Android adapter, official test/production units, consent and SDK initialization. |
| `hooks/use-interstitial-transition.js`, `app/quiz.js` | Completed-run recording and explicit safe results transitions. |
| `lib/audio-manager.js` | Independent ad music pause/resume. |
| `components/ad-privacy-options.jsx`, `app/settings.jsx`, `app/privacy-policy.jsx`, `data/privacy-policy.json` | Consent entry points and advertising disclosure. |
| `scripts/test-interstitial-ads.cjs`, `scripts/test-admob-consent.cjs`, `scripts/test-game-over-music.cjs` | Frequency/lifecycle, consent/configuration, and music regression coverage. |
| `docs/admob.md` | Setup, release declarations, validation and testing instructions. |
