const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const exploration = require('../lib/quiz-exploration');
const { withExploration, absenceProbability, isCorrectExplorationAnswer, NOT_HERE_ID, absentCollectionUpdate } = exploration;
const rules = require('../lib/trainer-path-rules');
assert.equal(fs.readFileSync('lib/quiz-exploration.js', 'utf8'), fs.readFileSync('functions/shared/lib/quiz-exploration.js', 'utf8'));
const { xpRequiredForLevel, getStreakBonusXP, calculateCollectionUpdate, getStarterBonusXP } = require('../lib/progression-rules');
const photo = id => ({ id, breed: id, breedId: id, uri: id, images: [id, `${id}-two`] });
const question = { choices: ['a', 'b', 'c', 'd'].map(photo), targetIndex: 0, targetBreed: 'a' };
const introduction = withExploration(question, { enabled: true, forceAbsent: true, random: () => .99, replacements: [photo('e')] });
assert.equal(introduction.isAbsent, true);
assert.equal(introduction.isNotHereIntroduction, true);
assert(isCorrectExplorationAnswer(introduction, NOT_HERE_ID));
assert(introduction.choices.every(choice => !isCorrectExplorationAnswer(introduction, choice.id)));
assert.equal(withExploration(question, { enabled: false, forceAbsent: true }).isAbsent, false);
assert.equal(withExploration(question, { enabled: true, forceAbsent: true, replacements: [] }).choices.length, 0, 'Never substitute a normal question for the required practice question');
assert.equal(withExploration(question, { enabled: true, previousQuestion: introduction, random: () => .99 }).isAbsent, false, 'Subsequent questions return to normal probabilities');
const generate = (previousQuestion, roll, replacements = [photo('e')], enabled = true) => withExploration(question, { enabled, previousQuestion, random: () => roll, replacements });
assert.equal(absenceProbability(), .10);
assert.equal(generate(null, .09999).isAbsent, true);
assert.equal(generate(null, .10).isAbsent, false);
const absent = generate(null, 0);
assert.equal(generate(absent, .27999).isAbsent, true);
assert.equal(generate(absent, .28).isAbsent, false);
assert.equal(absenceProbability(generate(absent, .9)), .10);
assert.equal(generate(null, 0, [], true).isAbsent, false);
assert.equal(generate(null, 0, [photo('e')], false).explorationEnabled, false);
for (const bad of [photo('a'), { ...photo('other-coat'), breedId: 'a' }, photo('b'), { ...photo('e'), images: ['b-two'] }]) {
  assert.equal(generate(absent, 0, [bad]).isAbsent, false, 'Fallback excludes target coats and duplicate photos');
}
assert.equal(question.choices[0].id, 'a', 'Generation never mutates the active question');
assert(isCorrectExplorationAnswer(absent, NOT_HERE_ID));
assert(!isCorrectExplorationAnswer(question, NOT_HERE_ID));
for (const choice of absent.choices) assert(!isCorrectExplorationAnswer(absent, choice.id));
assert(isCorrectExplorationAnswer(question, 'a'));
assert.deepEqual(absentCollectionUpdate(), { isNewBreed: false, newlyUnlockedCoats: [], unlockedCoats: [], isComplete: false, didCompleteBreed: false });

// Seeded randomized simulation measures each conditional probability separately.
let seed = 92183, previous = null;
const counts = [[0, 0], [0, 0]];
for (let i = 0; i < 200000; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const bucket = previous?.isAbsent ? 1 : 0;
  const next = generate(previous, seed / 2 ** 32);
  counts[bucket][0]++; counts[bucket][1] += Number(next.isAbsent);
  previous = next;
}
counts.forEach(([total, absences], i) => assert(Math.abs(absences / total - [0.10, .28][i]) < .006));
assert.equal(absenceProbability(null), .10, 'A fresh quiz has no previous encounter');

// Exercise the real generator with eligible breeds and multiple coat variants.
const source = fs.readFileSync('app/quiz.js', 'utf8');
const build = source.slice(source.indexOf('    const buildQuestion = useCallback('), source.indexOf('    const [activeQuestion'));
const map = Object.fromEntries('abcdefghi'.split('').map(id => [id, [photo(id), { ...photo(`${id}-coat`), breed: id, breedId: id }]]));
const ctx = vm.createContext({ ...exploration, eligibleTier: rules.eligibleTier, useCallback: fn => fn,
  catalogVariantMap: map, breedProgressRankByName: {}, earlyBreedIds: [], ownedInRun: { current: [] },
  isQuizBreedEligible: () => true, MIN_BREEDS_PER_QUESTION: 4, DECOY_BREED_KEY: '__decoy__', guided: false, notHereTutorialNeeded: false, playerProgressLevel: 13,
  recentBreedsRef: { current: [] }, shuffle: items => [...items].sort(() => Math.random() - .5),
  pickRandomCoatForBreed: id => map[id][Math.floor(Math.random() * 2)], decoyVariants: [], pickNextDecoy: () => null,
});
vm.runInContext(build, ctx);
const firstUnlocked = vm.runInContext('buildQuestion({ playerLevel: 5, forceNotHere: true })', ctx);
assert.equal(firstUnlocked.isAbsent, true, 'The first question after unlocking must answer Not Here');
assert.equal(firstUnlocked.isNotHereIntroduction, true);
assert.equal(firstUnlocked.choices.length, 4);
assert(firstUnlocked.choices.every(choice => choice.breed !== firstUnlocked.targetBreed));
assert(isCorrectExplorationAnswer(firstUnlocked, NOT_HERE_ID));
assert.equal(vm.runInContext('buildQuestion({ playerLevel: 4, forceNotHere: true })', ctx).isAbsent, false,
  'A forced introductory question cannot bypass tier eligibility');
assert(source.includes("String(forceNotHere) + ':'"), 'Unlock invalidates an already-prefetched normal question');
assert(source.includes('if (nextQuestion.isNotHereIntroduction) notHereUnlockQuestion.current.remaining = Math.max(0, notHereUnlockQuestion.current.remaining - 1);'),
  'Only presenting the forced question consumes it, not speculative preparation');
ctx.shuffle = items => [...items].reverse();
ctx.recentBreedsRef.current = ['a'];
ctx.previous = absent;
for (let i = 0; i < 100; i++) {
  const next = vm.runInContext('buildQuestion({ previousQuestion: previous })', ctx);
  assert.equal(next.targetBreed, 'a', 'Not Here retains the breed even when it is in recent history');
  assert.equal(next.choices.filter(choice => choice.breed === 'a').length, next.isAbsent ? 0 : 1);
  ctx.previous = next.isAbsent ? next : absent;
}
ctx.previous = question;
assert.notEqual(vm.runInContext('buildQuestion({ previousQuestion: previous })', ctx).targetBreed, 'a', 'Identifying a pictured breed resumes normal target selection');
ctx.recentBreedsRef.current = [];
ctx.shuffle = items => [...items].sort(() => Math.random() - .5);
for (const level of [4, 5, 80]) for (let i = 0; i < 500; i++) {
  ctx.level = level;
  const q = vm.runInContext('buildQuestion({ playerLevel: level })', ctx);
  assert.equal(q.explorationEnabled, level >= 5);
  assert.equal(q.choices.length, 4);
  assert.equal(new Set(q.choices.map(c => c.uri)).size, 4);
  assert.equal(q.choices.filter(c => c.breed === q.targetBreed).length, q.isAbsent ? 0 : 1);
}

// All trainer paths use the same durable tier event, including wildcard resume.
const xp = Array.from({ length: 4 }, (_, i) => xpRequiredForLevel(i + 1)).reduce((a, b) => a + b, 0);
for (const path of Object.keys(rules.config.paths)) {
  const state = { version: 3, revision: 1, progressionRevision: rules.config.progressionRevision,
    stage: 'complete', processedTiers: [1,2,3], completedEvents: ['tier:2', 'graduation'],
    chosenWildcards: [], wildcardAssignments: { 3: rules.config.paths[path].starters[0] },
    pending: { id: 'tier:3', tier: 3, phase: 'wildcard-reveal', explorationUnlock: true } };
  let profile = { selectedTrainerPath: path, totalXP: xp, trainerPathState: state };
  const beforeTier = { ...state, processedTiers: [1,2], pending: null };
  const unlocked = rules.transition({ ...profile, trainerPathState: beforeTier }, {}, { type: 'sync', revision: 1 });
  assert.equal(unlocked.patch.trainerPathState.pending.tier, 3);
  assert.equal(unlocked.patch.trainerPathState.pending.explorationUnlock, true);
  const result = rules.transition(profile, {}, { type: 'ack-wildcard', revision: 1 });
  assert.equal(result.patch.trainerPathState.pending.phase, 'exploration');
  profile = { ...profile, ...result.patch };
  const acknowledged = rules.transition(profile, {}, { type: 'ack-exploration', revision: 2 });
  assert.equal(acknowledged.patch.trainerPathState.pending, null);
  assert(acknowledged.patch.trainerPathState.completedEvents.includes('exploration'));
  assert.equal(rules.transition({ ...profile, ...acknowledged.patch }, {}, { type: 'ack-exploration', revision: 2 }), null);
  const oldPending = rules.transition({ ...profile, trainerPathState: { ...state, pending: { ...state.pending, explorationUnlock: undefined } } }, {}, { type: 'ack-wildcard', revision: 1 });
  assert.equal(oldPending.patch.trainerPathState.pending, null, 'A pre-existing Tier 3 reward does not introduce a new unlock popup');
  const existing = { ...state, completedEvents: [...state.completedEvents, 'tier:3'] };
  const migrated = rules.transition({ ...profile, trainerPathState: existing }, {}, { type: 'ack-wildcard', revision: 1 });
  assert.equal(migrated.patch.trainerPathState.pending, null, 'Existing players never replay exploration');
}

// Execute the actual callable in an in-memory transaction: absence earns score,
// XP and streak bonuses, never collection writes; duplicates are idempotent.
const server = fs.readFileSync(process.env.QUIZ_REWARD_FUNCTION_SOURCE || 'functions/index.js', 'utf8');
const callable = server.slice(server.indexOf('exports.trainerCorrectAnswer ='), server.indexOf('exports.finishTrainerQuiz ='));
const records = new Map();
const ref = path => ({ path, collection: name => ({ doc: id => ref(`${path}/${name}/${id}`) }) });
const userPath = 'users/test', sessionPath = `${userPath}/quizSessions/run`;
const breedId = rules.config.paths.companion.starters[0];
const coat = String(rules.config.breeds[breedId].defaultCoatId);
records.set(userPath, { totalXP: xp, selectedTrainerPath: 'companion', trainerPathState: { stage: 'complete', processedTiers: [1,2,3] } });
records.set(sessionPath, { score: 4, correctCount: 4, bestStreak: 4 });
records.set(`${userPath}/breedProgress/${breedId}`, { discovered: true, unlockedCoats: [coat], timesCorrect: 3 });
const writes = [];
const tx = { get: async r => ({ exists: records.has(r.path), data: () => records.get(r.path) }),
  create: (r, data) => { assert(!records.has(r.path)); records.set(r.path, data); writes.push(r.path); },
  set: (r, data) => { records.set(r.path, { ...records.get(r.path), ...data }); writes.push(r.path); },
  update: (r, data) => tx.set(r, data) };
const backend = { exports: {}, functions: { https: { onCall: fn => fn } }, uidFor: () => 'test',
  catalog: async () => ({ coats: { [breedId]: [{ id: coat, image_exists: true }] }, breeds: {}, rules }),
  db: { doc: ref, runTransaction: fn => fn(tx) }, assertActiveAccount: async () => {}, fail: message => { throw Error(message); },
  absentCollectionUpdate, calculateCollectionUpdate, getStarterBonusXP, getStreakBonusXP, stamp: () => 1 };
vm.runInNewContext(callable, backend);
(async () => {
  const action = { breedId, answeredCoatId: coat, answerId: 'answer', sessionId: 'run', isAbsent: true, correctStreak: 5, isFirstAttempt: true };
  const reward = await backend.exports.trainerCorrectAnswer(action, {});
  assert.equal(reward.xpAwarded, 20); assert.equal(reward.streakBonusXP, 10);
  assert.equal(reward.starterBonusXP, 0); assert.equal(reward.isNewBreed, false);
  assert.equal(reward.newlyUnlockedCoats.length, 0);
  assert.equal(records.get(sessionPath).score, 5); assert.equal(records.get(sessionPath).bestStreak, 5);
  assert(!writes.some(path => path.includes('breedProgress')));
  const writeCount = writes.length;
  assert.equal((await backend.exports.trainerCorrectAnswer(action, {})).duplicate, true);
  assert.equal(writes.length, writeCount);
  records.get(userPath).totalXP = xp - xpRequiredForLevel(4);
  await assert.rejects(backend.exports.trainerCorrectAnswer({ ...action, answerId: 'locked' }, {}), /Tier 3/);
  const images = {};
  vm.runInNewContext(fs.readFileSync('lib/quiz-question-images.js', 'utf8').replace('export async function', 'async function'), images);
  assert.equal((await images.loadQuizQuestionImages(absent, async uri => uri)).choices.length, 4);
  console.log('PASS: probability boundaries and 200,000-question simulation, 1,500 generated questions, all-path milestone persistence, absent-image decoding, server XP/streak/score, no discoveries, duplicate replay and Tier 3 gating.');
})().catch(error => { console.error(error); process.exitCode = 1; });
