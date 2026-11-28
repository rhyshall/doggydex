import { TRAINER_RANKS } from './progression-store';

// Player-facing copy is intentionally concise. Rule consistency is checked in
// scripts/test-about-help.cjs without exposing hidden Legendary breed names.
export function getHelpSections() {
  return [
    { id: 'getting-started', title: 'Getting Started', icon: 'pets', topics: [
      { heading: 'Choose Your Starter', text: 'Pick a starter dog from Companion, Sleuth, or Adventurer. Your choice determines your initial trainer path.' },
      { heading: 'Build Your First Collection', text: 'Choose your opening discoveries before beginning your quizzes.' },
      { heading: 'Your Loyalty Partner', text: 'Your original starter remains your loyal partner throughout your journey.' },
    ] },
    { id: 'quiz', title: 'Playing the Quiz', icon: 'quiz', topics: [
      { heading: 'Identify the Dog', text: 'Match the breed name to the correct photo to score points and earn XP.' },
      { heading: 'Not Here — Exploration', text: "Unlocks after Tier 3. Sometimes the breed you're searching for won't appear among the four dogs. Select 'Not Here' when none of the images matches the requested breed. Correctly recognizing an absent breed earns points and keeps your streak going." },
      { heading: 'Lives & Timer', text: 'Wrong answers or running out of time cost a life. The quiz ends when all lives are lost, but you keep your XP and discoveries.' },
      { heading: 'Streak Bonuses', text: 'Answer correctly in a row to earn bonus XP, starting at +10 XP for a 5-answer streak.' },
      { heading: 'Breed Pronunciation', text: 'Tap the speaker icon beside a revealed breed name to hear its pronunciation.' },
    ] },
    { id: 'xp', title: 'XP, Levels & Ranks', icon: 'trending-up', topics: [
      { heading: 'Earn XP', rewards: [
        { action: 'Correct answer', reward: '+10 XP' },
        { action: 'Original starter bonus', reward: '+10 XP' },
        { action: 'New breed discovered', reward: '+25 XP' },
        { action: 'New coat discovered', reward: '+15 XP' },
      ], text: 'Bonuses stack! Your original starter earns bonus XP every time, regardless of coat.' },
      { heading: 'Streak Bonuses', rewardHeaders: ['Streak', 'Bonus XP'], rewards: [
        { action: '5 correct answers', reward: '+10 XP' },
        { action: '10 correct answers', reward: '+20 XP' },
        { action: '15 correct answers', reward: '+30 XP' },
        { action: '20 correct answers, then every 5 more', reward: '+40 XP' },
      ], text: 'Answer correctly in a row to earn bonus XP. A wrong answer resets your streak. Each milestone bonus is added to your regular answer XP.' },
      { heading: 'Level Up & Rank Up', text: `Earn XP to level up and unlock new trainer ranks, starting at Level ${TRAINER_RANKS.find(rank => rank.minLevel > 1).minLevel}. Check your Profile to see your progress.` },
    ] },
    { id: 'collection', title: 'DoggyDex Collection', icon: 'menu-book', topics: [
      { heading: 'Discover Breeds', text: 'Correctly identify a new breed on your first attempt to discover it and unlock its first coat.' },
      { heading: 'Collect Coats', text: 'Identify additional coat variations to grow your collection.' },
      { heading: 'Complete Breeds', text: 'Collect every coat of a breed to mark it as completed.' },
    ] },
    { id: 'tiers', title: 'Tiers & Wildcards', icon: 'layers', topics: [
      { heading: 'Unlock New Tiers', text: 'Progress through 16 tiers as you level up, making new breeds available to discover in quizzes.' },
      { heading: 'Choose Wildcards', text: 'At certain tiers, choose an additional starter breed to add to your collection with its first coat.' },
      { heading: 'Keep Your Original Starter', text: 'Wildcards never replace your original starter or its loyalty bonus.' },
    ] },
    { id: 'legendary', title: 'Legendary Breeds', icon: 'auto-awesome', topics: [
      { heading: 'Celebrate Your Class Collection', text: "Discover every regular breed in a trainer class to celebrate completing that class. You don't need to collect every coat! Its Legendary then becomes discoverable in the quiz." },
      { heading: 'Explore All Three Classes', text: 'Complete each class to make its Legendary discoverable. Discover every regular breed across all three classes to make the shared Legendaries discoverable too.' },
      { heading: 'Discover a Legend', text: 'Identify a Legendary correctly in the quiz to add it to your DoggyDex and reveal its special celebration.' },
    ] },
    { id: 'leaderboards', title: 'Leaderboards', icon: 'leaderboard', topics: [
      { heading: 'Unlock Leaderboards', text: 'Reach Level 7 (Tier 4) to compete with other trainers.' },
      { heading: 'Climb the Rankings', bullets: [
        { label: 'Weekly & All-Time:', text: 'Best quiz scores' },
        { label: 'XP:', text: 'Total XP earned' },
        { label: 'Streak:', text: 'Longest correct-answer streak' },
      ], text: 'Higher scores earn higher rankings!' },
    ] },
  ];
}
