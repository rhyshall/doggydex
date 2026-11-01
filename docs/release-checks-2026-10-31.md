# Release checks: 2026-10-31

Historical snapshot: superseded by the [Internal Testing review](google-play-internal-testing.md).
The follow-up patched dependencies, resolved the listed regression failures and
passed backend acceptance on Node 22/Java 21. Remaining release gates are recorded
there; the original observations below are retained as evidence.

Status: **not cleared for production**. No deployment, submission or live data
mutation was performed during these checks. Live catalog/email checks were reads.
The checks used the existing Windows installation: Node 24.13.1 and Java 17.0.18.
Functions declare Node 22; repeat backend acceptance on that runtime before release.

## Passed

- Android production-mode Metro/Hermes export to `temp/release-android-export`.
  This is a JS/assets bundle, not a signed APK/AAB or native device test.
- Web static export to `temp/release-web-export`.
- TypeScript `tsc --noEmit`.
- Expo lint: zero errors, six unused-variable warnings.
- Root and Functions lockfile dependency declarations match their manifests.
  Expo's offline dependency check passed with its own reliability warning; this
  is not an online compatibility or security audit.
- 81 local regression scripts passed. Raw individual outputs are in
  `reports/release-local-tests.json`.
- Account-deletion Firestore/Auth demo emulator test, including cleanup and rules.
- Legacy quiz receipt demo-emulator test: concurrent replay, cross-date daily
  rewards and immutable receipt rules passed on the independent rerun.
- Headless Chrome pronunciation layout: 152 breeds at 320, 375 and 430px widths.
- Live trainer parity: 152 breeds, 593 coats, four path documents; classes,
  default coats, paths, unlock levels and Legendary settings match local source.
- Live image audit: 671 enabled references resolve locally; no missing, invalid
  or case-mismatched filenames and no available photo flags left disabled.
- Hosted email-handler page and its required assets respond successfully.
- No tracked files matched the targeted `.env`, Admin-key and private signing-key
  filename check. This narrow check is not a full secret/history audit.

## Corrected verifier

`scripts/verify-trainer-paths.cjs` still expected seven tier-15 slots. All three
final source lists and `test-skye-terrier.cjs` explicitly require eight. Updated
the verifier's expectations, preserving exact source/config comparison and full
coverage assertions. Local/shared/live checks passed afterward. No gameplay or
Firestore configuration changed.

## Unresolved failures

| Check | Observed result |
| --- | --- |
| `test-catalog-performance.cjs` | VM harness lacks `prepareQuizCatalog`, now imported by the catalog store. Update the harness to test the current cache path. |
| `test-quiz-feedback-timing.cjs` | Expected streak badge is absent from the harness's shallow tree; inspect the extracted floating component and timing contract before changing assertions. |
| `test-tier-discoverability.cjs` | An expected transition returns null during the tier/Wildcard sequence. Determine which state assumptions are obsolete versus incorrect behavior. |
| `test-wild-discovery-render.cjs` | Summary renders ten cards while the test expects four. Reconcile the intended presentation; do not label this a pass. |

The first broad run also invoked the legacy receipt suite without its emulator;
that prerequisite failure is separate from the local regression failures.
Its independent emulator rerun passed.

First-discovery follow-up: the user confirmed Poodle White and German Shepherd
Black & Tan. Explicit default assertions now cover both. The synthetic Sable
override fixture previously retained Black & Tan's existing default flag, creating
two competing defaults. The fixture now isolates its synthetic override without
changing real German Shepherd data or selection rules. The complete
`test-first-discovery.cjs` and `test-default-coats.cjs` suites pass. Four local
regression failures from the original run remain unresolved.

Trainer-emulator follow-up: the Tier 4 graduation assertion was obsolete. Current
app/server rules and dedicated graduation tests require processed Tier 5, with
graduation before its Wildcard. Updated the emulator test to assert no graduation
after Tier 4 and exact Wildcard restoration after Tier 5 graduation. The entire
`test-trainer-firestore.cjs` emulator suite now passes, including later race,
score-idempotency, migration, Legendary and access-control checks. No runtime or
live Firestore changes were required.

Lint warnings: unused `forFade` in `app/_layout.jsx`, and five unused bindings in
`components/auth-gate-screen.jsx`. `git diff --check` found two trailing-whitespace
lines in `app/quiz.js`. These were not automatically rewritten during the checks.

## External and manual gates

- Firebase's configured email action URL remains its default hosted handler,
  despite the custom page being available. Validate actual inbox delivery and
  return-to-app behavior; branded handling is not activated in outgoing links.
- After explicit user approval, `npm audit --omit=dev --json` completed for both
  dependency trees. Root: 70 affected package entries (4 critical, 26 high,
  38 moderate, 2 low). Functions: 15 (1 high, 14 moderate). These counts include
  transitive/aggregate findings and are not counts of distinct exploitable bugs.
  Root production dependencies include build tooling and Admin scripts; runtime
  reachability needs triage rather than assuming every finding ships to devices.
  Functions' high finding is `body-parser` denial of service
  (GHSA-27r3-jxmh-p828); npm reports a fix available. Some other suggested fixes
  require major Firebase/Expo/React Native changes and need compatibility review.
  No packages or lockfiles were changed and no `audit fix --force` was run.
  Raw results: `temp/release-audit-app.json` and
  `temp/release-audit-functions.json`. Vulnerability remediation is an additional
  release gate alongside the failing tests.
- Signed Android release/device tests, native Google OAuth, actual email delivery,
  production deletion-worker scheduling and store submission remain unverified.
- iOS has no configured bundle identifier in `app.json`; no iOS release test ran.
- At inspection, Git reported 746 changed paths including 574 untracked paths.
  Review and commit the intended source/assets before creating a reproducible
  release. No commit or staging operation was performed.

## Evidence

Local logs: `temp/release-lint.log`, `temp/release-types.log`,
`temp/release-android-export.log`, `temp/release-web-export.log`,
`temp/release-account-emulator.log`, `temp/release-trainer-emulator.log`,
`temp/release-legacy-emulator.log`, `temp/release-live-paths.log`.
Generated reports and emulator logs are local diagnostic artifacts; review before
sharing because administrative output can contain project/account details.
