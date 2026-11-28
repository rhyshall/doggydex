# Production release checklist

This is a runbook, not a production-readiness certification. Record the release
commit, app version, build number, backend/config versions, test results and known
limitations for each release. Commands below are run from the repository root.

## Resolve before shipping

- See the [Internal Testing review](google-play-internal-testing.md) for current
  results and manual release gates. Local regression and backend emulator suites
  pass. The build-tool high advisory is fixed; signing/device validation and email
  template configuration remain. The approved Functions dependency patch is deployed;
  see the linked review for its artifact verification and deployment record.
- Review the actual release diff, including untracked source, assets, Functions
  and lockfiles. This workspace has substantial pending work; a successful local
  build does not establish that every required file is committed.
- Confirm project selection. Every EAS build profile currently inherits the same
  Firebase project. Preview builds can affect production accounts.
- Follow [16-tier rollout](trainer-paths-16-rollout.txt): older 15-tier and newer
  16-tier validators are incompatible. Coordinate app, Functions and path settings;
  do not publish or roll back configuration independently.
  Its historical counts and Tier 5 leaderboard description need reconciliation
  with current configuration/tests, which describe Tier 4 gating.
- Recheck Firebase email templates. The existing [verification](email-verification.md)
  and [reset](password-reset.md) notes report `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`.
  A deployed branded page does not prove outgoing emails use it. Test a freshly
  received link and resolve the restriction if branded handling is required.
- Confirm deletion behavior and the actual personal-data inventory. Historical
  notes about live buckets or deployment status are not current infrastructure
  verification. Review [account deletion](account-deletion.md).
- Review privacy-policy/support content, image/audio usage rights, store metadata,
  signing and OAuth configuration for the release artifact. `app.json` currently
  defines Android package `com.rhys_hall.dogquiz` but no iOS bundle identifier;
  configure and validate iOS identity before an iOS release.

## Privacy publication checks

The in-app policy is maintained in `data/privacy-policy.json`. The November 25
update covers persistent account age verification, optional restricted regional
teen advertising, international adult consent, disabled analytics and deletion.
See [the deployment record](regional-advertising-rollout.md) for the public policy
URL, test APK and the pending coordinated backend enforcement rollout.

- The intended audience is now 13+. Update Play Console target audiences to the
  intended 13–15, 16–17 and 18+ groups, and remove under-13/all-ages marketing.
  This is distinct from the content rating. Google reviews the actual audience;
  a 13+ declaration alone does not establish compliance in every jurisdiction.
  The new client blocks reported under-13 players. DOB is sent transiently to
  Firebase for verification and is not persisted by the handler. Only eligibility
  and an age category persist; verified accounts skip repeat checks, and the
  previous 24-hour denial restriction is removed. Teen advertising requires an
  affirmative choice and fresh reviewed-region permission; unknown ages/regions
  remain ad-free. Analytics remains disabled.
  Test signed-build startup, deep links, restored sessions, shared devices,
  invalid dates, denial/relaunch, offline storage errors and network traffic
  before release. Existing underage accounts require review/deletion handling;
  full backend age enforcement must be coordinated with the required client
  update and does not retroactively delete existing underage account data.
- Automatic Firebase web Analytics initialization is disabled in the current
  source for all users pending age eligibility and optional analytics consent.
  This does not change previously deployed builds or AdMob's own data processing.
  Reconcile and publish the final privacy disclosures with the audience changes;
  Android UMP consent does not control web analytics.
- Confirm actual backend deletion deployment and retention of logs, backups,
  support correspondence, and administrative exports. The policy does not promise
  that deleting an account automatically erases independent Google ad/analytics data.
- Publish the policy at a public URL and configure it in Play Console and AdMob.
  Add or verify the public account-deletion request page required by the store.
  Firebase Hosting now serves `/privacy-policy.html` alongside account-action
  pages. A dedicated public deletion-request page still requires verification.
  Updating the in-app JSON alone does not republish the hosted policy.

## Local verification

Install from lockfiles with `npm ci` and `npm --prefix functions ci`. Prepare
shared Functions source before checking its parity:

```powershell
node scripts/prepare-trainer-functions.cjs
npm run assets:images:check
node scripts/verify-trainer-paths.cjs
node scripts/test-trainer-paths.cjs
node scripts/test-trainer-path-reconciliation.cjs
node scripts/test-quiz-tier-check.cjs
node scripts/test-quiz-sync-queue.cjs
node scripts/test-quiz-sixth-image.cjs
node scripts/test-quiz-first-photos.cjs
node scripts/test-quiz-question-handoff.cjs
node scripts/test-email-verification.cjs
node scripts/test-password-reset.cjs
node scripts/test-email-action.mjs
node scripts/test-hosted-password-reset.mjs
npm run lint
```

Resolve failures or record a reviewed exception. This focused list is not every
test: run feature-specific `scripts/test-*` suites for the release diff. Do not
blindly run every script: some tests require emulators, and administrative scripts
can mutate live data. Run the image audit in [image maintenance](image-catalog.md)
with authorized credentials; do not put those credentials in a build upload.

## Emulator checks

Use Java 21 and the installed Firebase CLI 15 with demo project IDs. Tests enforce a
`demo-` project and emulator environment variables. Prepare shared Functions and
install their dependencies first. In PowerShell:

```powershell
$env:GCLOUD_PROJECT = 'demo-doggydex'
npx firebase emulators:exec --config firebase.trainer-test.json --project demo-doggydex --only firestore "node scripts/test-trainer-firestore.cjs"
npx firebase emulators:exec --config firebase.account-test.json --project demo-doggydex --only firestore,auth "node scripts/test-account-deletion.cjs"
Remove-Item Env:GCLOUD_PROJECT
```

Use a dedicated shell or restore any previous `GCLOUD_PROJECT` afterward. Emulator
success does not verify live IAM, scheduler execution, email delivery or native
OAuth. Never point these fixture-writing tests at real user data.

## Build and device acceptance

The configured EAS profiles are `development`, `preview` and `production`.
Production increments the remotely managed build version. With the EAS CLI
installed and authenticated, build an Android preview using
`eas build --platform android --profile preview`, then the release candidate using
`eas build --platform android --profile production`. Builds upload source and
create remote artifacts; review `.easignore` and signing/environment settings first.
Run acceptance checks on the signed release candidate before store submission.

- Fresh install, cold launch, restored login and sign-out/account switch.
- Google and password sign-in, verification/resend, reset and deep-link return.
- New trainer setup, first discovery, tier/Wildcard selections and an existing
  account upgrade/reconciliation with preserved discoveries and XP.
- Quiz photos (including sixth slots), audio, background/resume, offline retry,
  reconnect and repeated answer delivery without duplicate rewards.
- Leaderboard eligibility, profile reads, collection completion and settings.
- Account deletion using a dedicated disposable account: reauthentication,
  pending state after restart, eventual completion and unaffected second account.
- Supported screen sizes, text scaling, reduced motion and network failures.

## Deploy and monitor

Deploy only reviewed backend/rule changes to an explicit project. The account
deletion guide documents a narrow rules deployment that preserves live rules;
do not replace the full live ruleset incidentally. `firebase.json` prepares shared
Functions with a predeploy hook; the dedicated deployment configs may bypass it,
so run `prepare-trainer-functions.cjs` manually when using those configs.

For the seven trainer/deletion Functions, use the exact deployment command in
[account deletion](account-deletion.md). Review the trainer-path rollout before
running configuration publication tools. `npm run deploy:email-page` builds and
deploys the email handler; it does not set Firebase template URLs or deploy the app.

After deployment, verify fresh test-account flows and monitor Function errors,
quiz synchronization failures, missing-image notices and `accountDeletionJobs`
retry/lease state. Confirm the deletion recovery scheduler is operating. Track
build identity alongside bug reports so stale clients can be distinguished.

## Recovery

Retain the previous app/backend sources and configuration backups. Pause rollout
if progression, authentication or deletion fails. Reproduce with disposable
accounts and inspect server status before manually editing player data. Retry
workers and the outbox are designed for transient failures; do not reset their
ledgers to make a failure disappear. Restore compatible code and configuration
together; after progression reconciliation, a configuration-only rollback is not
a supported recovery procedure.
