# Account age verification

## Privacy and ordering review (November 25, 2026)

The owner confirmed that DoggyDex is marketed exclusively to ages 13+, with
under-13s excluded from Play Console targeting. On that general/teen-audience
basis, sign-in precedes age screening. No username, gameplay, public trainer
access or advertising is available before successful screening. Authentication
does collect an email/account identifier and Google may supply a name/photo
before the age result is known. Analytics remains disabled.

Google Play distinguishes apps not designed for children from apps that include
children in their audience. A neutral screen must not prefill a qualifying date.
The FTC distinguishes general/teen audiences from child-directed mixed audiences;
mixed audiences must screen before collecting personal information. This change
is therefore conditional on the confirmed audience, not a blanket legal approval
for all countries or a mixed-audience implementation. A 13+ declaration alone
does not override actual marketing, design or audience evidence. Reassess the
ordering if those facts change, and assess local age/parental-permission rules
for release territories.

Sources reviewed:

- [Google Play target audience and neutral screens](https://support.google.com/googleplay/android-developer/answer/9867159?hl=en)
- [Google Play Families requirements](https://support.google.com/googleplay/android-developer/answer/9893335?hl=en)
- [FTC COPPA FAQs, general/teen and mixed audiences](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)
- [2025 amended COPPA rule](https://www.govinfo.gov/content/pkg/FR-2025-04-22/pdf/2025-05904.pdf)

Known underage users are blocked from the game and ads. Because authentication
has already occurred, their authentication data may already exist. The blocked
screen supplies the support/deletion contact; the operator must promptly review
known-child accounts and handle deletion/retention under applicable requirements.
This change does not silently delete existing accounts or progress on an entered
date, which may be a mistake. Do not treat a failed screen as parental consent.

## Data and access controls

`verifyAgeEligibility` requires Firebase authentication and derives the UID from
the verified callable context, never from request data. It validates calendar
dates and evaluates age using the server's UTC date. The DOB is transient request
data only: do not add request-body logging, error payload logging or tracing that
captures it. The handler stores no DOB, birth year or exact age.

`ageEligibility/{uid}` contains only `version: 1`, `eligible`, `audience`
(`under13`, `teen`, `adult`) and `verifiedAt`. Its schema is separate from
`users/{uid}` so verification cannot accidentally create an incomplete profile,
enroll an existing player into a tutorial, reset a username or overwrite progress.
Only the account owner can read it; all client writes/deletes are denied. Account
deletion removes the record. A successful grant is immutable through the callable;
a teen cannot submit a second DOB to promote that grant to adult advertising.
Without a DOB there is no automatic birthday-based promotion, so teens retain
restricted advertising treatment unless a future trusted reverification process is introduced.
Teen advertising additionally requires the [regional safeguards](teen-advertising.md).

Firestore owner/game/social writes and reads require the grant. Gameplay
transactions and the public-trainer callable independently enforce it because
Admin SDK operations bypass Firestore rules. Avatar writes also require it.
Public catalog/static image data is not private gameplay access.

The root gate does not mount gameplay providers or advertising until a fresh
server read confirms the current account's eligibility. Deep links cannot mount
protected routes before admission. Sign-out/account changes clear runtime
permission; late responses are discarded. The ad adapter checks current-account
verification rather than trusting the mutable audience helper or local storage.
Offline verification fails closed and offers Retry. A verified account needs a
connection at startup to confirm its status, but never needs to re-enter its DOB.

There is no denial timer. Old device retry keys are ignored. Failed checks can be
corrected without waiting 24 hours. This is self-reported screening: a false DOB
can still pass. It is not proof of identity, and a modified binary can render its
own local screens or call a third-party ad SDK; backend game access remains
protected. Preventing false ages requires a separate trusted age-assurance system.

## Rollout and validation

Deploy `verifyAgeEligibility`, the updated gameplay/public-trainer functions,
account-deletion cleanup, Firestore rules and Storage rules with the new client.
Old clients cannot satisfy the new rules, so coordinate a required client update.
Do not backfill grants from usernames, progress or old device flags. All existing
players without a server grant complete one check. Publish the updated privacy
policy and reconcile the Play Data safety declaration with transient DOB
processing and persistent age categories. The verification endpoint and additive
record rules are now deployed; full enforcement remains staged for the client
rollout. See [the deployment record](regional-advertising-rollout.md). Play/AdMob
Console declarations have not been changed.

Automated checks:

```sh
node scripts/test-account-age.cjs
node scripts/test-account-access-gate.cjs
node scripts/test-age-eligibility.cjs
node scripts/test-admob-consent.cjs
node scripts/test-interstitial-ads.cjs
node scripts/test-public-trainer.cjs
firebase emulators:exec --only firestore --project demo-age-verification --config firebase.trainer-test.json "node scripts/test-age-firestore.cjs"
```

On a rebuilt device client, test email and Google sign-in, email verification,
deep links to quiz/username setup, existing profiles, reinstall/device change,
sign-out/account switching, an interrupted submission, offline startup and restricted teen
ad treatment/unknown-region suppression. Inspect network/log capture to verify no DOB persistence and no
ad/consent requests before an eligible account with the required advertising permission. These device and production
rollout checks are separate from local unit/emulator tests.

Local validation passed the age service/UI/root tests, advertising consent and
frequency tests, onboarding and email-navigation regressions, Firestore emulator
access-control checks, and web/Android Metro exports. The broader trainer suite
passed rule enforcement and opening picks, then hit an existing XP expectation:
it expects level 2 after starting at 205 XP and adding 20, while current rules
still classify that total as level 1. No progression thresholds were changed here.
