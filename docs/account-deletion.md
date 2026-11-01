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
leaderboardRecords/{uid}, trainerMigrationBaselines/{uid}, userProgress/{uid}, and
current-device account caches. Current custom photos are in users/{uid} and are
removed with that document. The production inventory currently has no buckets.
If storage uploads are introduced, set ACCOUNT_DELETION_STORAGE_BUCKETS to the
comma-separated bucket names; the worker deletes only profile-images/{uid}/.
Deploy the storage deletion barrier before enabling those uploads.

Analytics has no implemented UID-to-Analytics-identifier mapping. This worker does
not claim Analytics erasure. Administrator-exported migration backups are outside
Firebase; review/delete applicable retained exports separately. Adding any new
personal-data store must extend this inventory and cleanup before release.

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
