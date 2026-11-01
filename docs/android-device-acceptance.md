# Android release-mode device check

**Ready for phone testing:** DoggyDex 1.0.0, version code 7.
[Download the signed APK (207 MB)](https://expo.dev/artifacts/eas/6pOuQXdxKk5imzqIpK9fO1Qjp3uV9nPcNLFiVFhKmbs.apk).
[EAS build record](https://expo.dev/accounts/rhys_hall/projects/dog-quiz/builds/7d14ee42-77df-4e62-bef8-da7c804f489a).

Artifact checks passed: package `com.rhys_hall.dogquiz`, target SDK 36, minimum
SDK 24, non-debuggable release, valid signature matching the EAS/Firebase
certificate, expected app/Google deep-link schemes, no camera/microphone
permissions, 16 KB ZIP alignment and all 48 arm64-v8a/x86_64 native libraries.
Evidence: `reports/android-internal-v7-validation.json`.

This is an APK for direct installation, not a Play submission or production AAB.
It was built from the current working tree; EAS's displayed last Git commit alone
does not describe all pending local changes. No files were staged or committed.

The `internal-testing` EAS profile inherits production settings and signing,
builds an installable APK, and needs no Metro development server. The production
profile still produces an AAB for Google Play. This APK uses the live Firebase
project: use a dedicated tester account, not an account containing valued progress.

Build v5 was canceled after the cloud SDK check identified an `expo-asset` patch
mismatch. The dependency was updated to 12.0.14; build v6 passed all 18 Expo
checks, but was replaced after manifest review found unused camera/microphone
permissions from the image-picker plugin. Build v7 explicitly blocks those two
Android permissions. Gallery profile photos, cropping and audio playback remain
supported; no iOS configuration was changed.

Install the provided APK on the Android phone. If Android requests permission to
install from the browser/download app, allow that installation. An APK is for
direct device testing; Play Internal Testing later requires the production AAB
and may use a different Play app-signing certificate.

Record phone model, Android version, build/version code, and the results below.
Do not send passwords, verification/reset codes, or full action URLs in a bug report.

| Check | Expected result |
| --- | --- |
| Cold launch and relaunch | Correct DoggyDex icon/splash; app opens without Metro, crashes or a blank screen. Existing progress survives relaunch. |
| New email signup | A fresh email arrives; unverified users remain at verification. Opening the link and returning to the app unlocks username setup/onboarding. Resend cooldown works. |
| Password reset | A fresh reset email lets you set a new password; the old password stops working. Reusing the link shows an expired/used-link state. |
| Google sign-in | Browser flow returns to DoggyDex and signs in to the intended account. Canceling returns safely; relaunch preserves the session. |
| Quiz and images | Questions, images, sound, answers, XP and collection progress work. Bernese Mountain Dog's sixth image is available when that coat/slot is displayed. |
| Offline/retry | Temporarily disable connectivity, then restore it. The app reports pending/error state, recovers and avoids duplicate rewards. |
| Progression | On a suitable tester account, Tier 4 does not graduate; Tier 5 performs graduation and returns to its Wildcard. Tier 15 has eight slots. |
| Account deletion (disposable account only) | Reauthentication succeeds for the intended account; confirmation queues deletion and signs out. Verify cleanup through backend checks before declaring erasure complete. |

Custom email page activation is currently blocked by Firebase's
`EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED` response. In Firebase Console > Authentication
> Templates, set the action URL to
`https://doggydex-f83a1.web.app/email-action` and check verification/password-reset
templates. Until this is saved, fresh emails continue using Firebase's default
page; automatic return links from the branded page cannot be accepted as tested.

If Google sign-in fails, record the error text and the step where it appears.
The existing EAS certificate matches Firebase's registered SHA-1/SHA-256; the
Google Cloud Android OAuth client's custom-URI-scheme option and consent-screen
test-user access still require confirmation on the actual device.

For a later Play-installed build, compare Google Play Console > App integrity >
App signing certificate with Firebase's Android SHA registrations. The current
verified fingerprint belongs to the EAS signing key; it does not prove that
Google Play will sign with the same key. Do not replace or regenerate the existing
EAS key merely to fix an OAuth configuration issue.

Artifact checks use Android SDK `apksigner verify --print-certs`, `aapt2 dump
badging`, and `zipalign -c -P 16 -v 4`, plus
`node scripts/verify-android-native-libs.cjs <apk>` to inspect ELF load-segment
alignment for arm64-v8a/x86_64. These checks complement physical-device testing;
they do not prove an email was delivered or that a Google browser login succeeds.
