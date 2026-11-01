# Architecture and data ownership

This describes repository implementation, not verified live deployment state.
`firestore.rules` and `storage.rules` define the exact client access conditions.

## App and backend

Expo Router uses `app/_layout.jsx` and `app/_layout.web.jsx` for platform entry
flows. Authentication, email verification, deletion status and onboarding gates
precede gameplay. Firebase Auth persists native sessions through AsyncStorage in
`lib/firebase-services.js`. Account changes must isolate caches and pending work.

Modern accounts use onboarding version 3. Trainer configuration currently uses
16 tiers and progression revision 2: these are separate version concepts.
`lib/trainer-path-config.js` decodes configuration and `lib/trainer-path-rules.js`
implements transitions. The backend reads `trainerPaths`, `breeds` and `coats`
and caches the catalog for up to 60 seconds. Bundled data does not prove what
configuration is deployed in Firestore.

`trainerPathAction`, `startTrainerQuiz`, `trainerCorrectAnswer` and
`finishTrainerQuiz` are callable Functions owning modern progression and quiz
records. Do not replace these with direct profile writes. Legacy compatibility
branches have different write permissions.

## Durable quiz work

`lib/quiz-sync-queue.js` maintains a per-account outbox with serialized storage,
retry and confirmed receipts. Operations retain identity across retries so
backend deduplication can prevent repeated rewards. Finishing a run preserves
answer ordering. Local queueing and animation are not server confirmation.

Receipts belong to the originating UID even when sign-out occurs during a request.
Keep account-switch, crash/retry and duplicate-request tests when changing this
code. Do not discard unconfirmed operations to hide a synchronization notice.

## Catalog and security boundaries

`breeds` and `coats` are top-level collections. Six images of a coat represent
one collectible, not six unlocks. Gameplay resolves photos through the generated
`lib/local-image-assets.js`; see [image maintenance](image-catalog.md).

Catalog and trainer configuration are client-readable and client-write-protected.
Modern progression, competitive records and leaderboard eligibility are backend
writes. Profiles are **not universally private**: current rules also permit
individual user-document reads by leaderboard-eligible signed-in users. Review
that boundary before adding sensitive profile fields.

`accountDeletionJobs/{uid}` freezes normal personal-data access and participates
in backend write transactions. New Admin writers must observe this barrier because
Admin SDK access bypasses client rules. Deletion removes Auth last; acceptance
does not mean completion. Extend the [deletion inventory](account-deletion.md)
whenever introducing another personal-data store.

## Generated artifacts

- `lib/local-image-assets.js`: generate from `img/` using `npm run assets:images`.
- `functions/shared/`: generate using `scripts/prepare-trainer-functions.cjs`.
- Email-handler theme/assets: prepare using `scripts/build-email-action.cjs`.
  `hosting/email-action/` also contains source logic and is not disposable output.
- Native build directories are ignored. Reproducible native settings belong in
  `app.json` and the Expo plugins, not only a local `android/` edit.

Version source, data, rules and lockfiles together. Local exports and administrative
reports may contain private data. `.easignore` controls build uploads separately
from `.gitignore`; neither should be assumed to exclude every local artifact.
