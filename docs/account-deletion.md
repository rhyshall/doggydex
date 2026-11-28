# Durable account deletion

The Google reauthentication callback remains owned by AuthSession; native routing
does not interrupt the pending Account action. The callable `deleteTrainerData`
accepts only its authenticated caller, requires authentication within five minutes,
and creates `accountDeletionJobs/{uid}` transactionally. Its response confirms
acceptance, not completion. The app never calls Firebase Auth `deleteUser` itself.

The job freezes all normal client personal-data access. All four trainer callables
also read the job within their write transactions so in-flight progression cannot
recreate data after deletion. Other future Admin SDK writers must use the same
transactional barrier. No client may write, delete or list deletion jobs; owners
may read their own status.

`processAccountDeletion` runs on job creation with retries enabled. It leases the
job for ten minutes (longer than the nine-minute invocation limit), deletes known
legacy owner-indexed documents in bounded pages, rechecks username ownership in
transactions, recursively deletes the user tree and UID-keyed auxiliary records,
and deletes Firebase Authentication last. Missing Auth users are successful retries.
`retryAccountDeletions` runs every fifteen minutes to recover interrupted workers,
expired leases and persistent failures beyond the event retry window. Job errors
store only an error code, not email, profile, photo or progress data.

Completed jobs retain UID, timestamps and status for 24 hours to block stale ID
tokens. The recovery sweep then removes that minimal tombstone. Do not reuse a
deleted UID for a new account. Signing up again normally gets a new UID.

The global AccountDeletionGate runs before progression providers. It displays
pending/complete status across restarts, prevents onboarding recreation and clears
local collection/setup caches on sign-out. A network error does not mean deletion
failed or was canceled. Users can leave while the worker continues. Local caches
on devices that never reconnect cannot be remotely erased.

Current scope: Firebase Authentication, all descendants of users/{uid}, usernames
whose uid matches, user_coats and user_breed_badges whose user_id matches,
leaderboardRecords/{uid}, trainerMigrationBaselines/{uid}, userProgress/{uid},
ageEligibility/{uid}, advertisingEligibility/{uid}, advertisingChoices/{uid}, and
current-device account caches. Current custom photos are in users/{uid} and are
removed with that document. The November 28, 2026 production inventory has no
user-upload buckets; its only bucket holds Cloud Functions deployment sources.
If storage uploads are introduced, set ACCOUNT_DELETION_STORAGE_BUCKETS to the
comma-separated bucket names; the worker deletes only profile-images/{uid}/.
Deploy the storage deletion barrier before enabling those uploads.

Analytics has no implemented UID-to-Analytics-identifier mapping. This worker does
not claim Analytics erasure. Administrator-exported migration backups are outside
Firebase; review/delete applicable retained exports separately. Adding any new
personal-data store must extend this inventory and cleanup before release.

## Public pages and retention operations

Canonical deletion URL: https://rhyshall.github.io/doggydex-privacy/account-deletion.html

Existing public repository: https://github.com/rhyshall/doggydex-privacy.
GitHub Pages publishes the root of `main` (legacy branch build, HTTPS enforced).
`index.html` and `privacy-policy.html` both contain the privacy policy; both must
link to `account-deletion.html`. The main app repository keeps the source pages.
Run `node scripts/prepare-hosted-privacy.cjs` to update the existing Firebase
Hosting mirror. No new hosting service is needed. Keep both deployments consistent.

### Enforcing the approved deadlines

Rhys Hall is the operator responsible for the manual steps below. The app does
not have Gmail deletion, an offline-export scrubber, or a support-case scheduler.
These deadlines are enforceable by the following manual process; publishing a
policy does not run that process. Review the private request queue every working
day and the purge queue at least weekly, with due dates set early enough to avoid
missing the limits. Do not put request emails, UIDs or evidence into public GitHub.

| Record/action | Deadline | Enforcement |
| --- | --- | --- |
| Verified external request | Complete within 30 days of ownership verification | Manual operator queue; record verified date and completion due date; escalate failed jobs before the deadline. |
| Completed deletion job | 24 hours after completion, removed at next successful 15-minute sweep | Existing `retryAccountDeletions`; outages can delay removal. Monitor failures and aged jobs. Pending jobs stay until success. |
| Deletion support emails and identifying case notes | No later than 90 days after resolution | Manual Gmail purge, including Sent, attachments and Trash, plus copies in the private request ledger. Archive is not deletion. Set a reminder before day 90; permanently delete, rather than relying on Gmail Trash expiry. |
| Residual account data in applicable backups/exports | No later than 90 days after account deletion | Manual inventory and purge. Check local `reports/`, `tmp/`, `temp/`, other operator machines, external drives and any synced copies. Remove affected account entries or delete the relevant export; empty recycle bins and handle sync-service version history. Do not restore erased accounts from retained exports. |
| Standard Cloud Logging bucket | 30 days | Production `_Default` retention verified through Logging API. |
| Required Cloud audit log bucket | 400 days | Production `_Required` retention verified through Logging API; separate security/audit retention, not erased per account. |

No scheduled Firestore backups or point-in-time recovery were enabled on November
28, 2026. Local administrative account exports do exist, separate from catalog-only
backups. Do not claim that there are no residual copies simply because Firestore
backup schedules are empty. These local exports are not touched by the worker.
Do not delete unrelated users' data while reviewing an export. If backups are
introduced, enforce a maximum 90-day residual-account retention before enabling
them and include all copies/versions in the inventory. Legally required holds
must document their basis and scope, restrict access, and end when no longer
required; they are not a general exception for convenience.

### Processing a verified email request

1. Receive the request at doggydex.support@gmail.com. Verify control of the
   account email or use an appropriate alternative ownership check if unavailable.
   Do not request passwords, sign-in codes, or unnecessary identification.
2. Record the verified date and a deadline within 30 days in a private work queue.
   In Firebase Authentication, locate the exact account and copy its UID. Compare
   the account email and trainer identity with the verified request.
3. Use the same durable deletion workflow as the app. In Firestore, create
   `accountDeletionJobs/{uid}` only if absent, with `status: "pending"`,
   `attempts: 0`, `leaseUntil: 0`, and `requestedAt`/`updatedAt` Timestamp values
   set to the current time. This admin action triggers `processAccountDeletion`.
   Never overwrite an existing job or delete Authentication first. An existing
   pending/retry job is recovered by the scheduler; investigate persistent errors.
4. Verify that the job is `complete`, the Authentication identity is gone, and
   the account's records in the scope above are absent. Do not equate an accepted
   request with completed deletion. Search applicable offline exports for that
   UID/email and schedule their removal within 90 days of this completion date.
5. Send the requester a completion response manually, describing any applicable
   residual retention. Record resolution date and the support-email purge deadline
   within 90 days. Set private reminders for both purge deadlines.
6. At each deadline, verify permanent removal, including Trash/recycle bins and
   copies. Remove identifying case notes with the support emails. Retain only
   non-identifying aggregate operational counts unless a documented legal hold
   applies. No email is automatically sent or deleted by this code.

### Verification on November 28, 2026

Demo emulator coverage includes paginated legacy cleanup, recursive orphan quiz
answers, age and advertising records, other-user isolation, fresh-auth enforcement,
retry after storage/Auth failures, stale-write denial and 24-hour job expiry.
A live synthetic account verified the deployed callable and worker remove all
of those account record types and Firebase Authentication. No real user's account
was deleted. No backend change was necessary; the new advertising records were
already included in production cleanup and are now explicitly tested.

## Deployment

Blaze is required for the worker and scheduler. No code changes the billing plan.
First run the Firestore/Auth demo emulator test. Deploy the narrow live-rule change
with `node scripts/deploy-account-deletion-rules.cjs --apply`; it preserves other
production rules. Do not deploy the complete local firestore.rules incidentally.
Run `node scripts/prepare-trainer-functions.cjs`, then deploy these functions using
firebase.account-deploy.json (bypasses a Windows predeploy-hook issue):

```
firebase deploy --config firebase.account-deploy.json --project doggydex-f83a1 --only functions:deleteTrainerData,functions:processAccountDeletion,functions:retryAccountDeletions,functions:trainerPathAction,functions:startTrainerQuiz,functions:trainerCorrectAnswer,functions:finishTrainerQuiz
```

Release the app after the rules and functions are live. Verify with a purpose-made
test account, never an existing real user's account. Backend failure/retry state is
visible in accountDeletionJobs and function monitoring; investigate persistent
retry jobs. Google verification remains necessary before requesting deletion.
