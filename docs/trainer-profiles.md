# Trainer profiles

`/profile` shows the signed-in trainer; `/profile?uid=...` shows the selected
leaderboard trainer. Home's Trainer Progress card, Account's identity username,
and all leaderboard rows (including the separate Your Rank row) open this screen.
Back returns to the originating screen, with Home as the direct-link fallback.

The page reads the selected `users/{uid}` document through a live listener. It
uses existing authenticated read access; no rules changes, new public collection,
or data migration is required. It does not query another trainer's private
`breedProgress` collection or show email/sign-in information. `lib/trainer-profile.js`
selects only display fields, reuses XP/rank calculations and profile-photo resolution,
and treats weekly scores from previous UTC weeks as zero.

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
