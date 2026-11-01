# DoggyDex

DoggyDex is a dog-breed photo quiz and coat collection app built with Expo SDK 54,
React Native, Expo Router and Firebase. Players choose a trainer path, discover
breeds, collect coats and earn progression and leaderboard records.

## Local development

Use Node.js 22 (also the Functions runtime), npm and the committed lockfiles.
Run commands from the repository root unless stated otherwise.
Firebase CLI 15 emulator checks require Java 21. Android is the current release
target; see the Internal Testing review for outstanding signing and Console steps.

```powershell
npm ci
Copy-Item .env.example .env
# Fill in .env before starting Expo.
npm start
```

If PowerShell blocks `npm.ps1`, use `npm.cmd` for these commands instead of
changing the machine's execution policy (for example, `npm.cmd ci`).

Use `npm run android` or `npm run ios` for a native build, or `npm run web` for
browser development. Android requires its native toolchain; local iOS builds
require macOS and Xcode. Test sign-in and deep links in a native preview build.

`lib/firebase.js` reads `EXPO_PUBLIC_FIREBASE_*`; Google sign-in settings are in
`.env.example`. Import initialized services from `lib/firebase-services.js`.
Public environment variables are bundled into the app. Never put Admin credentials
or server secrets in them, or commit `.env` or service-account keys.

EAS profiles in `eas.json` inherit the configured `doggydex-f83a1` project.
Development and preview builds are **not automatically staging environments**.
Use dedicated test accounts or explicitly configure another Firebase project.

## Repository map

| Path | Responsibility |
| --- | --- |
| `app/` | Expo Router screens and native/web root layouts |
| `components/`, `hooks/`, `styles/` | UI and lifecycle behavior |
| `lib/` | Firebase services, progression, catalog, audio and quiz synchronization |
| `data/` | Bundled catalog, trainer configuration and source inputs |
| `img/`, `assets/` | Bundled photos, illustrations, audio and icons |
| `functions/` | Authoritative trainer actions, quiz records and account deletion |
| `scripts/` | Tests, generators, audits and administrative migrations |
| `hosting/email-action/` | Verification/password-reset browser handler |
| `docs/` | Architecture, release and feature documentation |

`functions/shared/` is generated from selected root `lib/` and `data/` files by
`node scripts/prepare-trainer-functions.cjs`. Edit root sources, then regenerate.

## Common local checks

```powershell
npm run assets:images:check
node scripts/test-quiz-sixth-image.cjs
node scripts/test-image-size-compat.cjs
node scripts/test-quiz-sync-queue.cjs
node scripts/test-trainer-paths.cjs
node scripts/verify-trainer-paths.cjs
npm run lint
```

There is no umbrella `npm test`. These checks are a starting point; emulator tests
and live audits have different prerequisites. See the release guide.

## Documentation

- [Google Play Internal Testing readiness and security review](docs/google-play-internal-testing.md)
- [Android APK download and phone test checklist](docs/android-device-acceptance.md)
- [Release checklist and deployment](docs/release.md)
- [Architecture and ownership](docs/architecture.md)
- [Coat image maintenance](docs/image-catalog.md)
- [Firestore collections](docs/firestore_layout.txt)
- [16-tier rollout and compatibility](docs/trainer-paths-16-rollout.txt)
- [Account deletion](docs/account-deletion.md)
- [Email verification](docs/email-verification.md) and [password reset](docs/password-reset.md)
- [Trainer profiles](docs/trainer-profiles.md) and [onboarding](docs/player-onboarding.md)
- [Android startup](docs/android-startup.md)

Catalog seeding, migrations, Storage sync and deployment can write live data.
Read each script's arguments and credential handling before use; these are not
prerequisites for starting the app. Do not run the starter `reset-project` command.
