import { config } from './trainer-path-rules';
import { XP_REWARDS, TRAINER_RANKS } from './progression-store';
import { getStarterBonusXP, getStreakBonusXP } from './progression-rules';

// Read the installed trainer-path configuration (loaded by the app provider).
// No breed IDs or hidden breed names are exposed in this guide.
export function getHelpSections() {
  const starterXP = getStarterBonusXP({ firstDiscovery: { breedId: 'starter', isFirstDog: true } }, 'starter');
  const nextRank = TRAINER_RANKS.find(rank => rank.minLevel > 1);
  // The trainer-path state machine grants leaderboard eligibility at Tier 4.
  const leaderboardLevel = config.unlockLevels[3];
  return [
    { id: 'getting-started', title: 'Getting Started', icon: 'pets', paragraphs: [
      'Choose a starter from Companion, Sleuth or Adventurer. Your starter’s class sets your initial trainer path and the order in which you explore breeds.',
      'Confirm your starter, then follow the opening discovery choices: choose dogs from your first tier and from later tiers in your own class. These opening discoveries are added to your collection before your regular quizzes begin.',
      'Your original starter stays your loyalty partner, even when you collect other starter breeds later.',
    ] },
    { id: 'quiz', title: 'Playing the Quiz', icon: 'quiz', paragraphs: [
      'Read the breed name and tap the matching photo. Each correct identification adds one to your quiz score. Score and XP are different: XP helps your trainer level up.',
      'Wrong guesses and running out of time cost a life. Wrong answers earn no XP. When all your lives are gone, the quiz ends and shows your results; earned discoveries and XP are kept.',
      `Build your streak by identifying dogs correctly. Streak milestones award extra XP, starting with +${getStreakBonusXP(5)} XP at five correct answers.`,
      'Tap the speaker beside a revealed breed name to hear its pronunciation. Tap again to replay it; speech stops when you move to another question. The speaker appears on builds with speech support.',
    ] },
    { id: 'xp', title: 'XP, Levels & Ranks', icon: 'trending-up', paragraphs: [
      `A correct answer earns ${XP_REWARDS.CORRECT_ANSWER} XP. Identifying your originally chosen starter earns an extra ${starterXP} XP: ${XP_REWARDS.CORRECT_ANSWER + starterXP} XP in total before any other bonuses. Every coat of your original starter qualifies, every time; other starters collected later do not.`,
      `Streak and discovery bonuses can stack with answer XP. A new breed adds ${XP_REWARDS.NEW_BREED} XP and each new coat adds ${XP_REWARDS.NEW_COAT} XP.`,
      `XP fills your level bar. Higher levels unlock new trainer ranks; your first rank promotion is at Level ${nextRank.minLevel}. Your Profile shows your current rank and the next rank’s requirement.`,
      'Progress saves in the background. If you temporarily lose your connection, pending answers retry when syncing is available. Confirmed level-ups appear without stopping your next question.',
    ] },
    { id: 'collection', title: 'DoggyDex Collection', icon: 'menu-book', paragraphs: [
      'Identify an eligible undiscovered breed correctly on your first attempt to discover it and receive its default coat. After discovering a breed, correctly identify its other coats to collect them.',
      'Discovered means you have found the breed. Completed means you have unlocked all of its coats. These are separate milestones.',
      'Open DoggyDex to see your breeds and coats. The main collection percentage tracks breeds discovered, while separate counters show completed breeds and discovered coats. Your original starter has a golden paw indicator.',
    ] },
    { id: 'tiers', title: 'Tiers & Wildcards', icon: 'layers', paragraphs: [
      `Your path has ${config.unlockLevels.length} tiers. New tiers become available as you level up; DoggyDex shows the level required for each tier.`,
      'Unlocking a tier makes its breeds eligible to appear in quizzes; it does not automatically discover them. You still need to identify an undiscovered breed correctly on your first attempt. Opening discoveries and Wildcard choices are separate rewards.',
      'At tiers with a Wildcard, choose a starter breed you do not already own. It joins your collection with its default coat. This never replaces your original starter or gives that new starter the loyalty bonus.',
      'While an unlock is still being confirmed, quizzes continue using your last confirmed eligible breed pool.',
    ] },
    { id: 'legendary', title: 'Legendary Breeds', icon: 'auto-awesome', paragraphs: [
      'Legendary rewards recognize discovering all regular breeds in a trainer class. Finding each breed is enough; you do not need every coat.',
      'Your chosen class’s Legendary reward comes first. After that, completing discovery in another class can earn its class reward. Further shared rewards require discovering the regular breeds across all three classes.',
      'Keep exploring: the breeds themselves remain a surprise until you earn their discovery.',
    ] },
    { id: 'leaderboards', title: 'Leaderboards', icon: 'leaderboard', paragraphs: [
      `Leaderboards become available after Tier 4 is unlocked, currently at Level ${leaderboardLevel}. Start a new quiz after unlocking access to earn a competitive result.`,
      'Weekly and All-Time compare your best quiz scores. XP compares total trainer XP, and Streak compares your best recorded streak. Higher values rank first. Weekly scores use the week starting Monday in UTC.',
      'Your answer saves must finish before the quiz’s leaderboard result is finalized. If you are offline, reconnect so your pending progress and results can finish saving.',
    ] },
  ];
}
