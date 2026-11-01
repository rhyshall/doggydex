# Android startup splash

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
