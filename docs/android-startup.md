# Android startup splash

## November 27, 2026: black screen after the age/authentication update

Subsequent requested behavior: show sign-in once after this update, before DOB.
`lib/update-sign-in.js` now runs after Android auth restoration and before the
age observer starts. It signs out only Firebase and writes the fixed
`doggydex:migration:age-update-sign-in:v1` marker. Collection caches, settings,
pending saves and server data are untouched. Later launches/updates retain
normal session restoration; the marker is deliberately unrelated to build
version. Failed migration/storage operations show Retry and do not bypass
the sign-in step. `test-update-sign-in.cjs` covers this sequence, including
retrying a migration failure and then signing in. This supersedes the earlier
statement below that no automatic sign-out was introduced.

The current startup flow was audited, and the saved `builds/DoggyDex-v10.aab`
was inspected with the installed Hermes bytecode dumper. Its age gate contains
both `preventAutoHideAsync` and an `ImageBackground.onLayout` callback that
calls `hideAsync`. The build therefore does contain a dismissal callback; it
would be incorrect to claim that dismissal was entirely missing. There was
no connected Android device (`adb devices` returned an empty list), so there
is no device exception trace or verified reproduction of the reported launch.
The following are confirmed source-level defects, not proof of which one
occurred on the affected phone.

- Splash ownership was split between the age gate and the lazy gameplay
  layout. Signed-out startup did not own a dismissal callback; restoring a
  ready account could also skip the age screen and wait on profile setup
  before reaching the gameplay callback. Android's transparent splash icon
  over `#160800` makes an unreleased native splash appear black. A persistent
  root `View` now dismisses it on layout in every state, including errors.
  Asset/font warming no longer returns `null` or controls startup readiness.
- Returning players were forced through `upsertUserProfile` before mounting
  gameplay. The normal existing-profile path awaited `setDoc`, which can stay
  pending offline until the server acknowledges the queued write. Restoration
  now reads the existing profile without writing it. New-profile and explicit
  sign-in writes use transactions, which fail offline and reach recovery UI.
- A failed profile read was treated as a missing profile, constructing default
  rank and identity fields. Reads now require a server result and propagate
  failure. Transaction retries still preserve existing XP, level and counters.
- Firebase Auth 12.10's `registerStateListener` attaches a fulfillment-only
  handler to `_initializationPromise`. A restoration rejection can leave the
  age state loading and create an unhandled rejection; the public
  `authStateReady()` implementation delegates to that same listener. The age
  store now observes initialization before registering its single lifetime
  auth listener. Rejection produces an error state, never a fake signed-out
  state. This guarded internal-promise compatibility code must be reviewed
  on a Firebase SDK upgrade; the public method remains the fallback.
- Firebase initialization previously swallowed every synchronous exception
  and fell back to `getAuth`. Only `auth/already-initialized` now permits that
  fallback, retaining the existing AsyncStorage persistence configuration.
- Render and lazy module failures now have a root error boundary and Retry.
  Profile errors have their own retry action, rather than pretending to be
  an age-verification failure. DOB retry and sign-out errors remain visible.
  No timers, automatic sign-outs, storage clearing or account migrations were
  introduced. A permanently broken installed binary may still require an
  updated build; a React boundary cannot recover native process crashes.

### Age verification, navigation and retained data

Missing `ageEligibility/{uid}` produces `ask`, not `ready`, a new account, or
an endless loading state. Server verification writes only eligibility and
audience metadata. Existing profile and collection documents remain untouched.
Offline or denied age reads produce Retry and keep gameplay/ads gated. Late
responses cannot grant access after account switches. Email verification still
owns password-account setup after age verification.

The gate does not dispatch redirects. The existing `Stack.Protected` guards
own entry into authentication/verification routes; verified exits wait for
route registration. Navigation regression tests cover stale navigator targets,
unavailable destinations, deferred exits and account isolation. No redirect
loop was reproduced. This is not a real-device navigation certification.

### Validation performed

- Android production export with source maps and Hermes compilation passed:
  `npx expo export --platform android --output-dir tmp/startup-android --source-maps`.
- ESLint on the modified runtime files: zero errors, one pre-existing unused
  `forFade` warning.
- Passed: `test-startup-recovery`, `test-account-access-gate`, `test-account-age`,
  `test-age-eligibility`, `test-email-verification`, `test-verification-navigation`,
  `test-splash-handoff`, `test-username-handoff`, `test-home-profile-startup`,
  and `test-admob-consent` (all under `scripts/`, with `.cjs` suffixes).
- Real Firestore emulator: `test-age-firestore` passed, including an existing
  profile/collection without an age record, verification, unchanged progress,
  denied forged grants and account isolation. `test-quiz-answer-stats` passed
  with real transactions/rules, including concurrent retries preserving XP and
  counters. Test fixtures now explicitly supply the required age grant.
- Mocked React/native-layout tests cover signed-out, missing-DOB, ready and
  failed startup; rendering/module failure and Retry; failed auth restoration;
  existing-profile read-only startup; offline write rejection; retained settings.

### Remaining device verification

Install a newly signed Play internal-test build over the previous production
installation **without uninstalling or clearing data**. Record the installed
version code and retain the same UID, XP, coats, badges and preferences. Check
cold launches for an existing account without age verification, a verified
returning account, signed-out state and unverified email. Check offline launch,
reconnection plus Retry, deep links, and background/resume. Capture `adb logcat`
for ReactNativeJS/AndroidRuntime errors if any path fails. The export above is
a compilation artifact, not a newly signed or uploaded Play release.

References: [Expo root layouts](https://docs.expo.dev/router/basics/core-concepts/),
[Expo error boundaries](https://docs.expo.dev/router/error-handling/),
[Firebase Auth API](https://firebase.google.com/docs/reference/js/auth.auth).

The sections below describe the earlier artwork-size fix. Their description
of the gameplay layout owning native dismissal is superseded by the root shell.

## Cause and evidence

The Expo SDK 54 splash plugin was given `img/doggydex_splash.png`, a full
portrait composition, with `resizeMode: cover` and no `imageWidth`.
The installed `@expo/prebuild-config` implementation defaults the plugin image
width to 100 dp and uses `contain` when generating the Android icon, inside a
288-dp canvas. `cover` does not make Android's system splash full-screen.
Generating the drawable with the original settings reproduces a miniature of
the entire artwork. The React Native `SplashTransition` then renders the same
artwork with full-size `cover`, producing an apparent enlargement.

This configuration defect is reproduced locally; the exact installed phone
build has not been inspected. The local ignored `android/` directory contains
older splash resources and is excluded by `.easignore`, so it is not evidence
of the resources in a fresh EAS build.

The root and initial tab screen have no whole-screen scale animation. Loading
dots, the avatar, and the Play button animate individual elements only.
Firebase restores auth through AsyncStorage; the home screen shows
`SplashTransition` during auth/profile loading and retains its existing
redirects. Those state changes do not scale the root. Previously there was no
explicit startup asset/font readiness gate or native splash hide coordination.

## Change

Android's native splash keeps `#160800` and uses a transparent XML drawable
through the installed Expo splash plugin's Android `drawable.icon` option.
This prevents both the miniature artwork and an implicit launcher-icon
fallback. The full-size DoggyDex artwork, wash, and loading dots remain in
`SplashTransition` unchanged. iOS configuration and web layout are unchanged.

The Android root holds the native splash while bundled splash/background assets
and MaterialIcons load, then hides it on the full-size root's layout event.
The exit duration is zero. Asset failures are logged and release the gate so
they cannot permanently trap the app on the native splash. Network profile
requests remain handled by the existing loading screens and navigation logic.

## Verification

- ESLint on the root: no errors; existing unused `forFade` warning.
- Expo config introspection: splash theme references `splashscreen_logo`.
- Installed Expo drawable generator: original settings reproduce the miniature;
  updated settings copy the transparent drawable with no portrait bitmap.
- A physical-device release check remains required. Build a new Android EAS
  `preview` or `production` binary; an OTA update cannot replace native resources.
- Check cold launches in light/dark mode, signed out and signed in, including
  an unverified account, slow/offline startup, and a direct route/deep link.
  Check returning from Home/Recents separately from a cold launch.
- Expect a dark native background followed by full-sized RN content/loading
  artwork, with no small copy of the artwork. Android/OEM launcher and Recents
  window animations are separate system behavior and can still animate the
  whole app window; this change does not attempt to disable them.

References:
- https://docs.expo.dev/versions/v54.0.0/sdk/splash-screen/
- https://docs.expo.dev/develop/user-interface/splash-screen-and-app-icon/
- https://developer.android.com/develop/ui/views/launch/splash-screen

Expo Go/development-client launches are not authoritative splash tests: Expo
documents that they cannot fully reproduce standalone Android splash behavior.
