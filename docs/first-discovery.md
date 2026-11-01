# First Discovery / Trainer Style

New accounts explicitly enrolled with `onboarding.firstDiscoveryVersion: 1` enter
`/first-discovery` after completing the three guided tutorial answers. Normal quiz
entry also checks this gate, including after restarting the app. Existing accounts
without this marker are exempt; their existing collections are never used to infer
a First Discovery.

## Persistence and rewards

The user document stores `firstDiscovery` (breed ID/name, starting coat ID, timestamp),
`trainerStyle`, and `firstDiscoverySetup` (stage, starter offers and bonus choices).
Adventurers also store `adventurerBreedIds`. Offers and bonus selections are saved
transactionally with collection grants, so retries and competing devices cannot
choose again or award extra bonuses. Closing the app resumes the saved stage.
Native and web root layouts check unfinished setup when reopening Home or other
ordinary screens and return to First Discovery. Quiz retains its own tutorial
handoff, and authentication/username screens take precedence. Highlighting a starter
persists `selectedBreedId` without granting it; confirmation still grants atomically.
Only the final Start Playing action marks setup complete.

The starter pools and bonus counts live in `lib/first-discovery-rules.js`. The live
catalog must contain the starter breeds at level 1 with valid bundled images; Sleuth
starters need at least three coats. Starting coats use the breed document?s numeric `default_unlock_coat`, shared with trainer-path unlocks. The referenced coat must belong to the breed and have a usable bundled image; breeds with missing or unavailable defaults are not offered. This applies to First Discovery and Companion bonuses; quiz coat randomness is unchanged. Saved First Discovery coat IDs and new Companion
coat IDs are retained for their reveal. Grants reuse `calculateCollectionUpdate` and the existing
`breedProgress` schema without recording answers, XP, streaks or leaderboard scores.

Companion saves two disjoint three-card mystery offers and grants the selected breed
and its starting coat each round. Sleuth grants two random additional locked coats.
The Sleuth display name retains the stored `clever` style ID for existing accounts.
Adventurer saves three future-tier IDs without granting discoveries; the normal quiz
eligibility helper admits these IDs. DoggyDex uses that same eligibility to show
their mystery cards as "Ready to Discover" while keeping their names/images hidden
and their tiers otherwise locked until normal level progression.

The breed card/detail and account page read the permanent identity fields. Audio and
haptics use the existing settings-aware utilities, and celebration motion respects
Reduce Motion. No new backend deployment or Firestore rule change is required.

## Verification

Run `node scripts/test-first-discovery.cjs` and `node scripts/test-default-coats.cjs` to verify default selection. `node scripts/remove-first-discovery-defaults.cjs --apply` removes obsolete coat preference flags after validating breed defaults, with a backup. No player data is rewritten.

Defaults are curated common/recognizable coats, not a claim of measured worldwide
popularity. German Shepherd uses Black & Tan, Labrador Black, French Bulldog Brindle,
Golden Retriever Golden, Poodle White, Bulldog Red Pied, Beagle Black/Tan/White,
Rottweiler Black & Tan, Yorkie Blue & Tan, Boxer Fawn, Dachshund Black & Tan,
Husky Gray & White, Chihuahua Fawn, Border Collie Black & White,
Dalmatian White & Black, and Pug Fawn.

Selection references include [German Shepherd coat prevalence](https://articles.hepper.com/german-shepherd-colors/),
[UK Labrador study](https://d-nb.info/1170505422/34),
[Border Collie Museum](https://bordercolliemuseum.org/BCLooks/BC_Looks.html),
[Husky colors](https://www.huskycolors.com/genetic.html),
[Yorkie adult coloring](https://www.yorkieinfocenter.com/yorkie-colors), and
[Dachshund colors](https://www.caninejournal.com/dachshund-colors/).
Regional and coat-variety differences mean some breeds have several common choices.

Run `node scripts/test-first-discovery.cjs`, `node scripts/test-guided-quiz.cjs`, and
`node scripts/test-onboarding.cjs`. These cover all three bonuses, transaction retries,
concurrent choices, saved stages, invalid requests, account checks, old-account defaults,
tutorial handoff and unchanged progression fields.

On a device, use a fresh account for each style and complete the tutorial. Check small
screens, sound/haptics disabled, Reduce Motion, restarting during every bonus stage,
and an interrupted connection. Verify the permanent badge/profile details and confirm
an older account never enters selection. For Adventurer, verify future breeds remain
hidden until answered correctly. Bundling and mocked transaction tests do not replace
these device/real-Firestore checks.
