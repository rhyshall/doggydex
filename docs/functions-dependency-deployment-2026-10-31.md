# Functions dependency deployment: 2026-10-31

The user approved deploying the patched Functions dependencies. All seven
functions in `doggydex-f83a1`, `us-central1`, were updated successfully on Node 22.

The workspace contains newer application code than some live functions. To keep
the approved deployment dependency-only, each deployed source archive was
downloaded into an isolated local directory and given the patched Functions
lockfile. No workspace application code was substituted. The three deletion
functions shared an identical source archive; each trainer function retained its
own existing source version.

| Function | Previous version | Deployed version | Status |
| --- | --- | --- | --- |
| deleteTrainerData | 1 | 2 | ACTIVE |
| processAccountDeletion | 1 | 2 | ACTIVE |
| retryAccountDeletions | 1 | 2 | ACTIVE |
| trainerPathAction | 7 | 8 | ACTIVE |
| startTrainerQuiz | 4 | 5 | ACTIVE |
| trainerCorrectAnswer | 7 | 8 | ACTIVE |
| finishTrainerQuiz | 5 | 6 | ACTIVE |

Updates completed between 19:40 and 19:46 UTC. After deployment, all seven source
artifacts were downloaded again and compared with their originals. In every
artifact, **only `package-lock.json` changed**; no files were added. All contain
`body-parser` 1.20.9, replacing 1.20.8, and the exact audited lockfile with zero
critical/high findings (ten moderate findings remain).

Deployed lockfile SHA-256:
`3e0677928b05a4348c9f9bca818bbd9a48f16b480530fec5f21f65e29bcb3113`.

The deletion worker retains its Firestore creation trigger, retry policy and
540-second timeout. The recovery scheduler remains ENABLED every 15 minutes,
targeting the existing Pub/Sub topic. No account-deletion endpoint or scheduler
job was manually invoked. No Firestore rules, catalog documents, email templates,
Hosting or Play release were changed.

Firebase's scheduler update set the next execution to **19:55 UTC (15:55 Toronto)**.
The initial verification finished before that run was due. A follow-up read
subsequently confirmed a successful post-deployment execution at **20:10:14 UTC**
(970 ms, status `ok`), with zero errors in the inspected post-deployment entries.
No job was manually invoked. Evidence:
`temp/functions-deploy-verified/scheduler-execution.json`.

Local evidence (ignored by Git):
`temp/functions-deploy-baseline/metadata.json`,
`temp/functions-dependency-deploy/manifest.json`,
`temp/functions-deploy-verified/verification.json`, and
`temp/functions-post-deploy-health.log`. Original source archives are retained
locally for comparison/recovery; keep them private because deployed bundles can
include runtime configuration. Deployment logs are under
`temp/functions-deploy-*.log`.

This completes the dependency-deployment gate only. Newer workspace Functions
code has not been deployed by this operation. Remaining Android, authentication
and build-tool gates are in the [Internal Testing review](google-play-internal-testing.md).
