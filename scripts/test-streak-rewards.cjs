const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const rules = require('../lib/progression-rules');

const milestones = new Map([[5, 10], [10, 20], [15, 30], [20, 40], [25, 40], [30, 40]]);
for (let streak = 0; streak <= 30; streak++) {
  assert.equal(rules.getStreakBonusXP(streak), milestones.get(streak) || 0, `streak ${streak}`);
}
for (const invalid of [-1, 3.5, NaN, Infinity, undefined]) assert.equal(rules.getStreakBonusXP(invalid), 0);
assert.equal(rules.getStreakBonusXP(100), 40);

// Execute the actual store with an in-memory transaction adapter; no live data.
const source = fs.readFileSync(require.resolve('../lib/progression-store.js'), 'utf8');
const { code } = babel.transformSync(source, {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) {
      if (path.node.declaration) path.replaceWith(path.node.declaration);
      else path.remove();
    },
  } })],
});
const documents = new Map([
  ['users/player', { totalXP: 230 }],
  ['users/player/breedProgress/beagle', { discovered: true, unlockedCoats: ['coat'], completed: true, timesCorrect: 2 }],
]);
const context = vm.createContext({
  currentTrainerQuiz: () => null,
  ...rules,
  getPersonalizedRanks: () => ({ starter: 1, beagle: 4, bulldog: 4, akita: 8 }),
  breedProgressRanks: { starter: 1, beagle: 4, bulldog: 4, akita: 8 }, db: {},
  doc: (_db, ...parts) => parts.join('/'),
  serverTimestamp: () => 'timestamp',
  runTransaction: async (_db, callback) => {
    // Simulate a Firestore retry: the first attempt must not commit or award twice.
    const attempt = async (commit) => {
      const writes = [];
      const result = await callback({
        get: async (key) => ({ exists: () => documents.has(key), data: () => structuredClone(documents.get(key)) }),
        set: (key, value) => writes.push([key, value]),
      });
      if (commit) for (const [key, value] of writes) documents.set(key, { ...documents.get(key), ...value });
      return result;
    };
    await attempt(false);
    return attempt(true);
  },
});
vm.runInContext(code, context);

(async () => {
  const answer = { uid: 'player', breedId: 'beagle', availableCoatIds: ['coat'], answeredCoatId: 'coat', correctStreak: 5, answerId: 'first' };
  const reward = await context.recordCorrectAnswer(answer);
  assert.equal(reward.streakBonusXP, 10);
  assert.equal(reward.xpAwarded, 20);
  assert.equal(reward.totalXP, 250);
  assert.equal(reward.didLevelUp, true);
  assert.equal(reward.level, 2);
  assert.equal((await context.recordCorrectAnswer(answer)).duplicate, true);
  assert.equal(documents.get('users/player').totalXP, 250);
  assert.equal(documents.get('users/player/breedProgress/beagle').timesCorrect, 3);
  const ordinary = await context.recordCorrectAnswer({ ...answer, correctStreak: 6, answerId: 'second' });
  assert.equal(ordinary.streakBonusXP, 0);
  assert.equal(ordinary.xpAwarded, 10);
  const restarted = await context.recordCorrectAnswer({ ...answer, correctStreak: 3, answerId: 'new-streak' });
  assert.equal(restarted.streakBonusXP, 0, 'Three correct answers no longer earn a streak bonus');
  assert.equal(restarted.xpAwarded, 10);
  assert.equal(restarted.totalXP, 270);
  // Cross the trainer-title boundary at level four using streak XP.
  const rankFourXP = [1, 2, 3].reduce((sum, level) => sum + rules.xpRequiredForLevel(level), 0);
  documents.set('users/player', { totalXP: rankFourXP - 20 });
  const rankUp = await context.recordCorrectAnswer({ ...answer, answerId: 'rank-up' });
  assert.equal(rankUp.level, 4);
  assert.equal(rankUp.rankUps[0].minLevel, 4);
  assert.equal(rankUp.tierUnlocks[0].tierNumber, 2, 'The legacy fixture tier still unlocks independently of the trainer title');
  const levelFourXP = [1, 2, 3].reduce((sum, level) => sum + rules.xpRequiredForLevel(level), 0);
  documents.set('users/player', { totalXP: levelFourXP - 20, unseenTierUnlocks: [22] });
  const tierReward = await context.recordCorrectAnswer({ ...answer, answerId: 'tier-unlock' });
  assert.equal(tierReward.xpAwarded, 20, 'Tier unlocks award no additional XP');
  assert.equal(tierReward.tierUnlocks[0].tierNumber, 2);
  assert.equal(tierReward.tierUnlocks[0].total, 2);
  assert.deepEqual(Array.from(documents.get('users/player').unseenTierUnlocks), [22, 4]);
  assert.equal((await context.recordCorrectAnswer({ ...answer, answerId: 'tier-unlock' })).duplicate, true);
  documents.set('users/player', { totalXP: levelFourXP - 25 });
  const daily = await context.awardDailyQuizCompletion('player', new Date('2026-09-21T12:00:00Z'));
  assert.equal(daily.tierUnlocks[0].unlockLevel, 4);
  assert.equal(daily.xpAwarded, 25);
  assert.equal((await context.awardDailyQuizCompletion('player', new Date('2026-09-21T12:00:00Z'))).awarded, false);
  const retryAnswer = { uid: 'player', breedId: 'new-dog', availableCoatIds: ['a', 'b'], answeredCoatId: 'a', correctStreak: 1, isFirstAttempt: false, answerId: 'retry-discovery' };
  const noDiscovery = await context.recordCorrectAnswer(retryAnswer);
  assert.equal(noDiscovery.isNewBreed, false);
  assert.equal(noDiscovery.newlyUnlockedCoats.length, 0);
  assert.equal(noDiscovery.xpAwarded, 10, 'A retry earns answer XP but no discovery XP');
  const hidden = documents.get('users/player/breedProgress/new-dog');
  assert.equal(hidden.discovered, false);
  assert.equal(hidden.unlockedCoats.length, 0);
  assert.equal(hidden.firstDiscoveredAt, undefined);
  assert.equal(hidden.timesCorrect, 1);
  assert.equal((await context.recordCorrectAnswer(retryAnswer)).duplicate, true);
  const laterFirstTry = await context.recordCorrectAnswer({ ...retryAnswer, isFirstAttempt: true, answerId: 'later-first-try' });
  assert.equal(laterFirstTry.isNewBreed, true);
  assert.equal(laterFirstTry.xpAwarded, 50);
  assert.deepEqual(Array.from(laterFirstTry.newlyUnlockedCoats), ['a']);
  assert.equal(documents.get('users/player/breedProgress/new-dog').firstDiscoveredAt, 'timestamp');
  const knownBreedRetry = await context.recordCorrectAnswer({ ...retryAnswer, answeredCoatId: 'b', answerId: 'known-breed-retry' });
  assert.equal(knownBreedRetry.isNewBreed, false);
  assert.deepEqual(Array.from(knownBreedRetry.newlyUnlockedCoats), ['b']);
  assert.equal(knownBreedRetry.xpAwarded, 25, 'Existing breed coat rewards remain unchanged');
  const singleCoatRetry = await context.recordCorrectAnswer({ ...retryAnswer, breedId: 'single-coat', availableCoatIds: ['a'], answerId: 'single-retry' });
  assert.equal(singleCoatRetry.didCompleteBreed, false);
  assert.equal(singleCoatRetry.isComplete, false);
  documents.set('users/player', { totalXP: 230, firstDiscovery: { breedId: 'beagle', isFirstDog: true } });
  const starterAnswer = { ...answer, correctStreak: 1, answerId: 'starter-loyalty' };
  const starter = await context.recordCorrectAnswer(starterAnswer);
  assert.equal(starter.starterBonusXP, 10);
  assert.equal(starter.xpAwarded, 20);
  assert.equal(starter.totalXP, 250);
  assert.equal(starter.didLevelUp, true);
  assert.equal((await context.recordCorrectAnswer(starterAnswer)).duplicate, true);
  assert.equal(documents.get('users/player').totalXP, 250);
  const stacked = await context.recordCorrectAnswer({ ...starterAnswer, answerId: 'starter-streak-coat', correctStreak: 5, availableCoatIds: ['coat', 'new-coat'], answeredCoatId: 'new-coat' });
  assert.equal(stacked.xpAwarded, 45, 'Base 10 + starter 10 + streak 10 + coat 15');
  assert.equal(stacked.starterBonusXP, 10, 'Every coat and consecutive correct answers qualify');
  assert.equal(documents.get('users/player').firstDiscovery.breedId, 'beagle');
  console.log('First-attempt discovery, retry XP, later discovery, existing coat unlocks and idempotency passed.');
  console.log('Streak milestones, non-milestones, transaction retries, duplicate answers, XP preservation, level and trainer rank-ups passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
