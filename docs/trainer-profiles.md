# Trainer profiles

`/profile` shows the signed-in trainer; `/profile?uid=...` shows the selected
leaderboard trainer. Home's Trainer Progress card, Account's identity username,
and all leaderboard rows (including the separate Your Rank row) open this screen.
Back returns to the originating screen, with Home as the direct-link fallback.

Own profiles retain the live `users/{uid}` listener. Other profiles use the
authenticated `getPublicTrainer` callable, which returns explicit public fields
and sanitized `users/{uid}/breedProgress` records. No leaderboard eligibility or
sharing opt-in is required. Firestore rules restrict full account documents and
raw collection reads to their owner; the callable performs no writes and excludes
email, providers, authentication details, and private nested fields. Deleted or
deleting trainers are unavailable. No data migration is required.

First Discovery photos open `RunDiscoveriesModal`, the same contain-fit image
viewer used on Game Over, with breed/coat labels and a profile-specific Back label.
Missing images retain the placeholder. Android Back, the close button and
accessibility escape dismiss the preview without changing navigation.

The entire collection card opens the owner's `/doggydex` or
`/trainer-collection?userId=...`. The public route reuses `DoggyDexScreen` with
explicit read-only data: the same cards, sorting, filtering, unknown states and
coat viewer. Owner loading, persistent collection caches, tutorial writes,
tier-read receipts and quiz actions are disabled. Back returns to the originating
profile. Public reads share an account-scoped, in-memory 30-second cache and
in-flight request deduplication; sign-out clears it. Public data never replaces
the owner's local collection. Summary counts come from progress and the catalog.

Profile-to-collection navigation hydrates from the completed public cache before
its first render. Public requests have a 15-second end-to-end deadline, including
the auth-header preflight that precedes Firebase SDK timeouts. Failed/timed-out
requests leave the cache; Retry starts a new request, and late results cannot
replace it. Auth initialization and owner snapshots also have a loading deadline.
Loading/errors use the shared `DoggyDexNavigation`, transparent app background,
centered content, and an explicit Retry action; public headers show the trainer's
name. Development logs include the target UID and error code, never account data.

Deploy `functions:getPublicTrainer` and `firestore:rules` with the updated client.
The new client requires the callable; older clients that read other trainers'
full user documents will lose that access when these privacy rules take effect.
For example: `firebase deploy --only functions:getPublicTrainer,firestore:rules`.

`lib/trainer-profile.js` reuses XP/rank calculations and profile-photo resolution,
accepts Firestore or callable date values, and treats previous weeks' scores as zero.

Displayed information: username, photo, full join date when available, trainer
rank, level, XP progress/remaining, next rank, high score, weekly best, best streak,
total XP, First Discovery and Trainer Style. Older accounts without a First Discovery
or Trainer Style omit the Journey section. Account retains profile editing and
security actions; its former Journey section now lives here.

`node scripts/test-trainer-profile.cjs` verifies summaries, weekly rollover, old
accounts, all three navigation entry points, own/other profile reads, loading,
missing/error/sign-out states, and Back navigation. Device QA should cover long
usernames, large text, scrolling, profile-photo rendering, and returning to the
selected leaderboard tab after viewing another trainer.

Public access checks: `scripts/test-public-trainer.cjs` (allowlists and auth),
`scripts/test-public-trainer-firestore.cjs` (demo Firestore emulator rules),
`scripts/test-public-dex.cjs` (target data, read-only isolation and browsing), and
`scripts/test-profile-collection.cjs` (counts, errors and account changes).
The latter uses real React hooks with controlled requests to reproduce stalled
loading and retry. `scripts/test-trainer-collection-route.cjs` checks the shared
loading/error header, cached-data handoff, empty collections, and Back behavior.
