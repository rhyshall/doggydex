# First-time player onboarding

The account's `users/{uid}.onboarding` map is the source of truth. It contains
`version`, `eligible`, the individual `hasSeen*` flags, `hasStartedFirstQuiz`,
`hasCompletedFirstQuiz`, `hasCompletedGuidedTutorial`, and
`guidedTutorialCorrectAnswers` (0–3). No device-local completion boolean is used.

## Migration

- Existing versioned onboarding is preserved exactly, including interrupted runs.
- Any pre-existing, unversioned profile is exempt, even if its XP is zero. Missing
  tutorial fields never imply a new player.
- Before a missing profile can enroll, server reads check `userProgress/{uid}`,
  `users/{uid}/breedProgress`, `user_coats`, and `user_breed_badges` for legacy
  history. Any history exempts that account too.
- Initialization is transactional and precedes normal profile creation in
  `upsertUserProfile`. Concurrent initializations cannot reset progress.
- Failed server reads never produce new-player defaults. Sign-in can still
  proceed; an unversioned profile is treated conservatively as exempt next time.
- This requires no bulk migration or rule change: the existing owner-only profile
  writes cover the nested map. No production profiles are changed by the tests.

## Presentation and persistence

Home waits for its normal loading/auth/username checks before claiming the welcome.
The welcome is personalized. Start Tutorial opens `/quiz?mode=tutorial`;
Explore first dismisses the welcome but leaves Start Tutorial on Home.
After a saved step, Home offers Resume Tutorial. Once completed, Home offers
Play Quiz. Previously exempt users and users who already completed a real quiz
are not automatically enrolled in this new flow.

Guided mode keeps three correctly answered practice questions, unlimited retries,
no real countdown, and no permanent XP, discoveries, scores, daily bonuses or
leaderboard writes. Only the existing tutorial checkpoints and seen flags persist.

The guided tutorial has four short prompts: matching a photo, earning XP,
collecting coats, and streak bonuses. It opens directly into practice after one
instruction, without separate lives, timer or collection-browsing lessons. The
completion screen briefly explains three lives and wrong-answer/timeout penalties.

After question one, a short XP prompt explains leveling up to unlock breeds.
Its optional example uses the existing correct-answer XP value and actual
second tier unlock level. Trainer titles and breed tiers have separate milestones.
Reaching a tier makes its mystery breeds available in quizzes; it does not discover
them automatically.

Question two retains the existing practice discovery celebration, then explains
collecting the coat shown in an answer. An illustrative three-coat breed can be
advanced from 1/3 through COMPLETE with a trophy. The caption explains that real
coat totals vary and repeat discoveries do not add a second copy of the same coat.

After question three, players can preview the first streak milestone, derived
from the shared XP rules (currently five correct answers for +10 bonus XP). This
is an explicit example, not a reward for the three-question practice streak.
The final lesson shows Locked, Ready to Discover, Discovered and Complete, plus
A?Z/Tier organization and the All/In Progress/Completed filters.

Intermediate lesson pages stay within the current question checkpoint. Only
continuing past its final lesson saves that question. Failed saves are retryable;
resuming after interruption uses the existing monotonic 0?3 progress. Completed
accounts are not re-enrolled. The real quiz remounts with fresh lives, score and
streak. Practice lessons scroll on small screens and remain until dismissed.
Unseen lives/rank hints still provide contextual reinforcement during real play.

While a coachmark is shown, `QuizCoachmarkBackdrop` renders a light Expo blur and
12% warm dim over the quiz content, outside the coachmark's native Modal window.
This lets Android sample the underlying quiz rather than a transparent modal.
The card and CTA remain sharp. Android explicitly enables `dimezisBlurView` for
SDK 54; iOS uses the native default. The overlay fades in with the card and out
over 100ms immediately on dismiss/continue (including while checkpoints save),
then unmounts. Reduced motion removes the fade; the overlay never handles touches.

Each hint is claimed in a Firestore transaction immediately before presentation.
This makes the account flag durable before the player can close the app, and two
devices cannot both claim the same hint. A failed claim does not show a hint or
block the quiz. There is a small intentional fail-closed window: closing the app
between the successful claim and its first painted frame may skip that hint.

The quiz queue waits for existing transitions, rewards, timeouts, and exit
dialogs. XP guidance waits until after +XP feedback; discovery guidance follows
the existing collection celebration. Streak feedback appears temporarily at reward milestones beginning at five correct
answers; its hint waits for a bonus award.
Life guidance follows the first lost life, including timeouts, with an outline on
the actual HUD. The clock pauses while a hint is visible; scoring, life loss, XP
amounts, and question generation are unchanged. Answering dismisses the hint.

The first-life reminder stays visible until the player taps Continue. Other hints
dismiss after a short reading interval or on tap. Screen-reader users get
tap-to-dismiss without a timeout. Motion reduction is respected and touch sounds
use the existing settings-aware audio manager. All core tutorial hints stop after
the first completed quiz. Rank guidance remains eligible until the first actual
rank reward recap, which may occur in a later session.

## Verification

Run `node scripts/test-onboarding.cjs`, `node scripts/test-guided-quiz.cjs`,
`node scripts/test-streak-rewards.cjs`, and `node scripts/test-tutorial-concepts.cjs`.
They exercise the real store functions against a transaction adapter, including
transaction retries, concurrent claims, legacy records, zero-score completion,
and XP preservation, plus the actual tutorial hook's queue lifecycle. Guided tests
exercise the actual screen answer/continue handlers with controlled animations
and persistence: repeated wrong answers, exact question count, no bonus at three, interactive concept examples,
preview-only rewards, failed saves, and unchanged normal-quiz penalties.

Device checks: fresh username → Home → Explore → first quiz; repeat on another
device; interrupt after a seen hint; finish with zero correct answers; trigger
correct/discovery/streak/life feedback; reach a rank later; switch accounts; test
small screens, large text, screen reader, reduced motion, and muted audio. Live
Firestore and physical-device checks require a signed-in test account/device.
