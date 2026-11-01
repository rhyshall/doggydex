# First Google Play Internal Testing review

Reviewed 2026-10-31. **Local validation passes; the release is not yet cleared for
Play upload.** Play signing-certificate/device checks and Console configuration remain. The
build-tool `image-size` high vulnerability is now fixed through a tested API
adapter around the patched upstream parser. The user-approved [Functions dependency deployment](functions-dependency-deployment-2026-10-31.md)
is complete; all seven functions are ACTIVE with their original application code
preserved. No app was submitted or live user data manually changed. iOS release
work is deferred.

This report supersedes the earlier same-day release check results.

## Changes and security results

Reviewed both original npm reports and additionally audited development tooling.
Counts below are affected package entries, including inherited findings, not
distinct vulnerabilities or proof that each package executes on Android.

| Audit | Before: critical / high / moderate / low | After |
| --- | --- | --- |
| Root, omit development dependencies | 4 / 26 / 38 / 2 | 0 / 0 / 33 / 2 |
| Root, including development dependencies | 5 / 30 / 93 / 6 | 0 / 0 / 66 / 2 |
| Functions runtime | 0 / 1 / 14 / 0 | 0 / 0 / 10 / 0 |

Compatible dependency patches and narrow overrides resolved the actionable
critical/high findings. No `npm audit fix --force` was used. Expo SDK 54, React
Native 0.81 and Firebase client 12 were retained.

Two tooling-only major updates were explained before applying: root
`firebase-admin` 10 to 13 (moved to development dependencies; no app imports), and
`firebase-tools` 13 to 15. The CLI now requires Java 21 for emulator tests. Removed
unused Expo module-authoring tooling, and declared `jsdom` explicitly for existing
DOM tests. Functions retain their existing Admin/Functions major versions.

| Exposure | Findings reviewed and disposition |
| --- | --- |
| App navigation/runtime | Patched `nanoid`. Fixed `decode-uri-component` malformed-link denial of service affecting `query-string`, navigation and Router using upstream 0.5.1 with only its export converted to CommonJS. The licensed compatibility source, upstream hash and removal instructions are in `vendor/decode-uri-component`; source-parity and actual query-string tests pass. A direct ESM override would break the existing consumers. |
| Firebase Node/Admin code and maintenance scripts | Patched `protobufjs`, `@grpc/grpc-js`, `@fastify/busboy`, `jsonwebtoken` and affected Google Cloud dependency chains through compatible patches and the root Admin update. Updated `undici`, `websocket-driver` and `ws` Node transport copies. An npm production dependency label does not establish Android reachability for Node-specific implementations. |
| Build/dev server tooling | Patched `shell-quote`, `tar`, `@xmldom/xmldom`, `brace-expansion`, `browserslist`, `compression`, `fast-uri`, `js-yaml`, `node-forge`, `picomatch`, `postcss`, `source-map-js` and affected ancestors. Narrow same-major overrides pin patched PostCSS and gRPC versions. |
| Development-only tooling | Updated CLI dependencies, including `flatted`, `form-data` and `path-to-regexp`. Removing unused module-authoring tooling also removes its obsolete test/build dependency tree. No high/critical finding remains unique to development dependencies. |
| Cloud Functions | `body-parser` 1.20.8 to 1.20.9 fixes the compressed-request denial of service finding. Functions lockfile patches eliminate all high/critical findings. **Deployed with user approval and verified in all seven live source artifacts.** |

**Resolved high: `image-size`**, used by Metro asset inspection and maintenance
scripts. Replaced the vulnerable 1.2.1 parser with upstream 2.0.4. A small private
adapter preserves Metro's callable CommonJS API and synchronous filename reads;
all format parsing goes to the unchanged patched package. The upstream package
remains visible to npm audit under an alias. No vulnerability was suppressed or
accepted, and Expo/Metro were not upgraded. See
[`vendor/image-size-compat`](../vendor/image-size-compat/README.md) for the API
boundary, upstream integrity, validation and removal instructions.

Regression tests prove bounded rejection of crafted ICNS/JXL/HEIF inputs, exercise
Metro's real buffer/file asset APIs and read all 763 local breed images through
both call signatures. Android export passed afterward. A refreshed read-only
Firestore snapshot also passed all 671 enabled references, 152 defaults and 790
static references. The npm lockfile dry-run passed. Updated root audits in
`temp/image-size-audit-app.json` and `temp/image-size-audit-all.json` both contain
zero critical/high findings; moderate/low findings remain as listed below.

Remaining root moderate/low findings principally involve glob/minimatch build
traversal, UUID buffer APIs, Babel source maps and deepmerge, plus inherited
Expo/RN findings. Functions retain moderate `qs` and UUID findings and inherited
Google Cloud/Admin entries. These are not reported as fixed or automatically
unreachable; do not feed attacker-controlled query objects into optional `qs`
serialization APIs or expose unauthenticated administrative endpoints. Reassess
after upstream compatible releases. Raw before/after reports are local under
`temp/release-audit-*.json` and `temp/internal-audit-*-final.json`.

## Authentication and custom email page

Verification reloads the Firebase user and refreshes the token before allowing
progress. Password reset verifies the action code before confirming the new
password. The hosted page handles expired/invalid codes and does not follow
arbitrary return URLs. Its explicit return links are `dogquiz://verify-email`
and `dogquiz://login`; unsupported modes use the fixed Firebase handler.
Regression tests for these flows pass. Actual inbox delivery and native browser
return still require testing on the signed Android build.

Live read-only configuration shows email/password enabled and authorized domains
`localhost`, `doggydex-f83a1.firebaseapp.com`, `doggydex-f83a1.web.app`.
**The current email action URL is still Firebase's default
`https://doggydex-f83a1.firebaseapp.com/__/auth/action`.** Deploying a branded page
alone does not change outgoing emails.

In Firebase Console > Authentication > Templates, configure the verification and
password-reset action URL to
`https://doggydex-f83a1.web.app/email-action`. Test newly sent emails after saving;
old links do not demonstrate the new template configuration. Earlier notes record
`EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`; resolve that through the Console/Firebase
support if it recurs. No template change or live email send was made in this
review. The implementation uses a custom scheme link, not Firebase Dynamic Links.
See [Firebase custom email handlers](https://firebase.google.com/docs/auth/custom-email-handler).

## Android build, Google Sign-In and signing

- Package: `com.rhys_hall.dogquiz`; EAS project
  `e11cffd5-b99d-4471-bb52-8bc133c53eac`, owner `@rhys_hall/dog-quiz`.
- Production EAS profile now explicitly builds an Android App Bundle, pins Node
  22.23.4 and increments the remotely managed version code. All profiles inherit
  the same live Firebase project; preview is not isolated staging.
- A signed **release-mode test APK**, version code 7, now builds successfully.
  All 18 Expo cloud checks pass after the compatible `expo-asset` 12.0.14 patch.
  [Download and device checklist](android-device-acceptance.md). It is not a
  production AAB or Play submission.
- Android OAuth client configuration matches `google-services.json` and EAS.
  The app and reauthentication use the same reverse-client-ID custom scheme and
  authorization-code/PKCE flow. No OAuth secrets were retrieved.
- In Google Cloud Console, verify that the Android OAuth client permits the
  custom URI scheme used by this flow and that consent-screen testing users are
  allowed. Check this on an installed release build. See
  [Google OAuth client configuration](https://support.google.com/googleapi/answer/6158849?hl=en).
- Establish/confirm the EAS Android upload key and enable Google Play App Signing.
  Compare the **Play app-signing certificate**, not just the EAS upload certificate,
  with Firebase Android SHA registrations. Register the correct SHA-1/SHA-256 and
  corresponding Android OAuth client as needed. Only one certificate pair is
  currently registered in Firebase; it has not been proven to be the Play key.
  See [Expo signing credentials](https://docs.expo.dev/app-signing/app-credentials/).
- Follow-up signing check: the existing default EAS key's SHA-1 and SHA-256
  exactly match the Firebase registrations below. The test APK reuses that key;
  no private key was downloaded or regenerated. Play's separate certificate
  still needs verification once Play App Signing is configured.
- Firebase's registered SHA-1 is
  `5e868d467bd368e395f2c1bc044f1de4c77d49ae`; SHA-256 is
  `cccdbf88be7d173528e713dd88ccdb62537653d8a2050c1cb602dc039eff2936`.
- The signed v7 APK targets API 36, is non-debuggable and passes signature,
  16 KB ZIP alignment and ELF alignment checks for all 48 64-bit libraries. Its
  app and Google OAuth schemes are present. Unused camera/microphone permissions
  were explicitly blocked on Android and are absent from the artifact; gallery
  profile photos and audio playback remain supported. Recheck the eventual
  production AAB and Play-installed build. See
  [Android page sizes](https://developer.android.com/guide/practices/page-sizes).

After approval, create the production build with `eas build --platform android
--profile production`. Do not run submission automatically. In Play Console,
create/select the matching app, configure its Internal Testing track and tester
list/opt-in URL, and complete applicable policy, privacy, data-safety, account
deletion and content declarations. Validate the Play-installed build with a
tester account; the Play signing key may differ from a sideloaded build's key.

## Account deletion and backend

Live read-only inspection confirmed all three deletion functions are ACTIVE on
Node 22. `processAccountDeletion` triggers on job creation with retry enabled;
`retryAccountDeletions` subscribes to the matching Pub/Sub topic. Cloud Scheduler
is ENABLED every 15 minutes (America/Los_Angeles), with recent successful function
completion logs and no errors in the inspected recent sample. This verifies
scheduling/execution, not a destructive end-to-end deletion of a live account.

Local emulator tests verify ownership, deletion barriers, recursive cleanup,
retry recovery, leases, Auth-last ordering and preservation of another user's
data. Worker timeout is 540 seconds and the lease is 600 seconds. The sweep
paginates jobs; completed tombstones are retained temporarily.

`ACCOUNT_DELETION_STORAGE_BUCKETS` is not configured live. Current profile photos
are embedded in the user document and no app Storage-upload calls were found.
If historical/future user uploads exist under `profile-images/{uid}/`, configure
the relevant buckets before claiming those uploads are deleted. Shared breed
assets must not be treated as per-user data.

The patched dependencies were subsequently deployed with user approval. All
seven functions are ACTIVE, and deployed source comparisons prove that only the
lockfile changed. Existing function code and Firestore configuration were
preserved. See the [deployment record](functions-dependency-deployment-2026-10-31.md).

## Test results

Validation used Node 22.23.4 and Java 21 for emulator acceptance.

| Check | Result |
| --- | --- |
| Local script suites | 87/87 passed in the initial review; the additional image-size/Metro security regression also passed |
| Firestore/Auth emulators | Account deletion, trainer backend and legacy receipt suites passed |
| Browser pronunciation layout | All 152 breeds at three widths passed; Chrome required execution outside the process sandbox |
| TypeScript | Passed |
| ESLint | Zero errors; six existing unused-variable warnings |
| Android Metro/Hermes export | Passed; this is not a native signed AAB |
| Signed Android APK v7 | Build and 18 Expo checks passed; signature matches EAS/Firebase; API 36, non-debuggable, no camera/microphone permissions, 16 KB ZIP/64-bit ELF checks passed |
| Clean root lockfile install | `npm ci --ignore-scripts --no-audit --no-fund` passed; decoder integration/source-parity test passed again after reinstall |
| Catalog/path checks | 152 breeds, 593 coats, 671 enabled image references; sixth Bernese tricolor image enabled; Tier 15 has eight slots |

Resolved earlier failures without changing gameplay: cache tests now exercise the
actual snapshot TTL/expiry/error behavior; feedback tests mount real floating
components with independent hooks and verify cancellation/timing; discovery
render tests retain full fixture coverage; graduation assertions match the Tier 5
handoff enforced by the application/backend. Poodle defaults to White, German
Shepherd to Black & Tan. The old Tier 4 null-pending assertion was a test fixture
issue, not a missing production graduation transaction.

Evidence: `reports/internal-testing-local-tests.json`,
`temp/internal-emulators.log`, `temp/internal-android-export.log`,
`temp/internal-lint-final.log`, `temp/internal-types-final.log`, and sanitized live
metadata in `temp/internal-firebase-state.json`. Local logs are diagnostic
artifacts, not files to upload to EAS or commit indiscriminately.

## Git review and reproducibility

The earlier report counted 746 changed paths. This task's starting snapshot had
747 status entries as work continued. Reviewed path groups: 277 `img`, 37
`assets`, 167 `scripts`, 69 `reports`, 55 `lib`, 49 `components`, 19 `app`, 18
`docs`, 12 each `data`/`hooks`, five `functions`, 20 root files and seven other
single-entry groups. Status directories can represent multiple nested files;
this inventory is not a claim that every pre-existing code change was audited.

Updated `.gitignore` to exclude local `temp`, stale Expo backups, Firebase caches,
emulator/debug logs, agent state, sensitive migration/backup reports, APK/AAB and
signing artifacts. Mirrored signing/build exclusions in `.easignore`, which takes
precedence over `.gitignore` for EAS uploads. Existing source, generated application asset maps, breed
images/audio, Functions, hosted email sources and reviewed reports remain
eligible for version control. The URI fix and image-size adapter must be included in Git and
EAS uploads. No files were discarded, reset, staged or committed.

Before building, review intended deletions/replacements and commit the complete
release source/assets/lockfiles together. Ignore patterns do not untrack files
already committed. Keep service accounts, `.env`, upload keys and administrative
backups out of Git/build uploads. Preserve the root and Functions lockfiles and
use `npm ci` for reproducibility; emulator contributors need Java 21 with CLI 15.
Two pre-existing trailing-whitespace lines in `app/quiz.js` were reported by
`git diff --check`; they were left untouched to avoid unrelated source edits.

## Remaining release gates

1. **Completed:** fixed `image-size`, verified malformed-input rejection and
   Android export; both root audits have zero critical/high findings.
2. **Completed:** deploy the approved Functions dependency patch and verify all
   seven live artifacts, ACTIVE status and scheduler configuration.
   A normal post-deployment scheduler execution was confirmed successful at
   20:10:14 UTC (see the deployment record).
3. Configure branded email action templates and verify newly delivered links.
4. **EAS key confirmed:** signed v7 APK matches Firebase SHA registrations. Play's
   app-signing certificate and device OAuth behavior still require confirmation.
5. Build a signed AAB after approval; verify target SDK, native compatibility and
   install through Play Internal Testing.
6. On-device smoke test sign-up, verification, password reset, Google sign-in and
   reauthentication, offline/retry behavior, six-image breeds, Tier 5 graduation,
   Tier 15's eight slots, and deletion with a disposable tester account.
7. Review/commit the intended Git changes and complete applicable Play Console
   declarations. iOS is outside this release's scope.
