# Regional advertising rollout — November 25, 2026

## Deployed

- Firebase project: `doggydex-f83a1`, functions in `us-central1`.
- New functions: `verifyAgeEligibility`, `setTeenAdvertisingChoice`,
  `getAdvertisingRegionChallenge`, `getRegionalAdvertisingPermission`.
- Updated cleanup: `deleteTrainerData`, `processAccountDeletion`,
  `retryAccountDeletions` remove age, advertising choice and permission records.
- Cloudflare: https://doggydex-advertising-region.dog-quiz.workers.dev/region
  with request logging disabled and 30 requests/minute per signed account
  pseudonym per Cloudflare location. Missing limiter/configuration fails closed.
  See [Cloudflare rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).
- Shared signing key stored only in Firebase Secret Manager and Worker secrets.
  Firebase supplies the non-secret regional endpoint in authenticated challenges.
- Public policy: https://doggydex-f83a1.web.app/privacy-policy.html
  Regenerate the hosted copy with `node scripts/prepare-hosted-privacy.cjs`.
- Additive Firestore rules allow owner reads of server-only age and advertising
  records. Active ruleset: `46d2b353-b854-4c7a-953a-e951746abd7b`.

## Rollout boundary

Global age enforcement is **not yet deployed** to gameplay/public-trainer
functions, Firestore or Storage. Existing production clients lack the new
verification flow, so enabling those gates before the client rollout would
lock players out. No existing player records or progress were migrated.

The new Android client blocks unknown/underage access, but until the final
backend rollout this is not a claim that older or modified clients are blocked.
The full source rules and gameplay function changes remain ready for coordinated
deployment after device validation and availability of the required client update.

APK build: [Expo build 9e31d5e8](https://expo.dev/accounts/rhys_hall/projects/dog-quiz/builds/9e31d5e8-08cf-4852-9c45-3c9c70366ce1),
profile `internal-testing`, version code 9. Uses Google test inventory, not live ads.
Build completed successfully. [Download the signed test APK](https://expo.dev/artifacts/eas/ifamBs0Wd0kX3aswZH2UJD6Sc2lN4iwvWTc16UvSp-I.apk).
No Play Store submission or AdMob/Play Console declaration changes were made.

## Verified

Live smoke test at 2026-11-26 03:56 UTC verified the public policy, unauthenticated
denial, owner-only age reads, denial of client age promotion, transient DOB,
no implicit advertising opt-in, signed Cloudflare region, server allowlist decision
and withdrawal. The synthetic Auth account and all its records were deleted.
An initial HTTP 401 during new-function IAM propagation cleared on retry.

Local regional, client endpoint, consent and withdrawal tests passed. Lint had
zero errors and six existing unused-variable warnings. Prior Android native
compilation, Metro export and Firestore emulator security checks passed.

## Remaining release checks

1. Install the APK and verify sign-in, one-time age verification, retained
   username/progress, relaunch/reinstall/account changes, teenage choice/withdrawal,
   under-13 blocking, and unknown-region suppression.
2. Inspect SDK/network behavior on device: TFUA, NPA, G content cap, RDP and adult
   UMP handling. Verify AdMob partner/message settings and Play audience/Data safety
   declarations; publish the policy URL there.
3. Coordinate required-client availability with full age-gated gameplay functions,
   Firestore and Storage rules. Preserve the current production rules backup.
4. Only after release checks, build the public-production profile with the explicit
   live-ad approval setting. The test APK cannot serve production inventory.

Regional coverage remains Canada except Quebec and US CA/CT/NY. Other states,
countries, unknown locations and expired reviews deny teen ads. Adults continue
through the international consent-managed flow.
