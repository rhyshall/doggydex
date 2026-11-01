const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const progressionRules = require('../lib/progression-rules');
const breedProgressRanks = require('../data/breed-progress-ranks.json');
const bundled = require('../data/dog-breeds.json').breeds;

function load(file, bindings = {}) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [() => ({ visitor: {
      ImportDeclaration(path) { path.remove(); },
      ExportNamedDeclaration(path) { if (path.node.declaration) path.replaceWith(path.node.declaration); else path.remove(); },
    } })],
  });
  const context = vm.createContext({ console, ...bindings });
  vm.runInContext(code, context);
  return context;
}
const rules = load('lib/first-discovery-rules.js', { ...progressionRules });
const TRAINER_STYLES = vm.runInContext('TRAINER_STYLES', rules);
const onboarding = load('lib/onboarding-rules.js');
const plain = value => JSON.parse(JSON.stringify(value));
const breeds = bundled.map(breed => ({ id: breed.breed_id, data: { breed_id: breed.breed_id, breed_name: breed.breed, default_unlock_coat: breed.default_unlock_coat, progress_rank: breedProgressRanks[breed.breed_id] } }));
const coats = bundled.flatMap(breed => breed.coats.map(coat => ({ id: coat.coat_name, data: coat })));
const catalog = rules.buildFirstDiscoveryCatalog(breeds, coats, filename => fs.existsSync(`img/${filename}`));
assert.equal(catalog.poodle.coats[0].id, 'poodle__white');
assert.equal(catalog.german_shepherd.coats[0].id, 'german_shepherd__black_tan', 'German Shepherd defaults to Black & Tan');
const liveBreeds = breeds.map(b => b.id === 'german_shepherd' ? { ...b, data: { ...b.data, class: 'adventurer', default_unlock_coat: coats.find(c => c.id === 'german_shepherd__sable').data.coat_id } } : b);
const liveCatalog = rules.buildFirstDiscoveryCatalog(liveBreeds, coats, () => true);
assert.equal(liveCatalog.german_shepherd.coats[0].id, 'german_shepherd__sable', 'Live default overrides legacy bundled preferences');
assert.equal(liveCatalog.german_shepherd.class, 'adventurer');
assert(!rules.buildFirstDiscoveryCatalog(liveBreeds, coats, filename => !filename.includes('sable')).german_shepherd, 'Do not offer a substitute for an unavailable live default');
for (const breed of Object.values(catalog)) {
  assert.equal(breed.coats[0].order, breed.defaultCoatId);
}
assert(!rules.buildFirstDiscoveryCatalog(breeds.map(b => ({ ...b, data: { ...b.data, default_unlock_coat: undefined } })), coats, () => true).poodle, 'Missing defaults must not select an arbitrary coat');
assert(!rules.buildFirstDiscoveryCatalog(breeds, coats, filename => !filename.includes('german_shepherd_black_tan')).german_shepherd, 'Unavailable defaults must not select a different coat');
for (let i = 0; i < 100; i++) {
  const choices = rules.getStarterChoices(catalog);
  assert.equal(choices.length, 3);
  assert.equal(new Set(choices.map(choice => choice.breedId)).size, 3);
  for (const choice of choices) assert(TRAINER_STYLES[choice.style].breeds.includes(choice.breedId));
}
assert.equal(Object.values(catalog).filter(breed => breed.level === 1).length, 16);
assert(!rules.needsFirstDiscovery({}));
assert(!rules.needsFirstDiscovery({ onboarding: { eligible: true, hasCompletedGuidedTutorial: true } }));
assert.equal(onboarding.initialOnboardingState({ profileExists: true }).firstDiscoveryVersion, 0);
assert.equal(onboarding.initialOnboardingState({ profileExists: false, hasLegacyProgress: true }).firstDiscoveryVersion, 0);
assert.equal(onboarding.initialOnboardingState({ profileExists: false }).firstDiscoveryVersion, 3);

const documents = new Map();
const merge = (old = {}, patch) => {
  const next = plain(old);
  for (const [key, value] of Object.entries(patch)) next[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(next[key], value) : plain(value);
  return next;
};
function validate(value) {
  if (Array.isArray(value)) { assert(!value.some(Array.isArray), 'Firestore cannot store arrays inside arrays'); value.forEach(validate); }
  else if (value && typeof value === 'object') Object.values(value).forEach(validate);
}
const snapshot = key => ({ exists: () => documents.has(key), data: () => documents.has(key) ? plain(documents.get(key)) : undefined });
let offline = false, tail = Promise.resolve();
const auth = { currentUser: { uid: 'player' } };
const firestore = {
  auth, db: {}, doc: (_db, ...parts) => parts.join('/'), collection: (_db, ...parts) => parts.join('/'), serverTimestamp: () => 'server-time',
  runTransaction: (_db, callback) => {
    const work = async () => {
      if (offline) throw Error('offline');
      const attempt = async commit => {
        const writes = [];
        const result = await callback({
          get: async key => { assert.equal(writes.length, 0, 'All transaction reads precede writes'); return snapshot(key); },
          set: (key, patch) => { validate(patch); writes.push([key, plain(patch)]); },
        });
        if (commit) writes.forEach(([key, patch]) => documents.set(key, merge(documents.get(key), patch)));
        return result;
      };
      await attempt(false); // Simulate a Firestore retry; no reward may be duplicated.
      return attempt(true);
    };
    const result = tail.then(work); tail = result.catch(() => {}); return result;
  },
};
const progression = load('lib/progression-store.js', { ...firestore, ...progressionRules, ...require('../lib/personalized-progression'), breedProgressRanks });
const store = load('lib/first-discovery-store.js', { ...firestore, ...rules, TRAINER_STYLES, getLevelProgress: progression.getLevelProgress, grantDiscoveryCoats: progression.grantDiscoveryCoats });
const profile = () => documents.get('users/player');
const progress = () => [...documents].filter(([key]) => key.startsWith('users/player/breedProgress/')).map(([, value]) => value);
const act = action => store.advanceFirstDiscovery('player', catalog, action);
function newAccount() {
  documents.clear();
  documents.set('users/player', { username: 'Trainer', totalXP: 0, highScore: 0, bestStreak: 0, onboarding: { ...plain(onboarding.initialOnboardingState({ profileExists: false })), firstDiscoveryVersion: 1, hasCompletedGuidedTutorial: true } });
}

async function run() {
  newAccount();
  for (const stage of [undefined, 'choose', 'first-reveal', 'companion-pick', 'companion-reveal', 'bonus', 'complete']) {
    profile().firstDiscoverySetup = stage ? { stage } : undefined;
    const input = { profile: profile(), pathname: '/', loading: false, error: null, verificationRequired: false };
    for (const pathname of ['/', '/doggydex', '/account', '/profile']) {
      assert.equal(rules.shouldResumeFirstDiscovery({ ...input, pathname }), stage !== 'complete', `Reopen ${pathname} at ${stage}`);
    }
    for (const pathname of ['/quiz', '/first-discovery', '/login', '/signup', '/oauthredirect', '/verify-email', '/username-setup']) {
      assert.equal(rules.shouldResumeFirstDiscovery({ ...input, pathname }), false, 'Do not interrupt tutorial or authentication');
    }
    assert.equal(rules.shouldResumeFirstDiscovery({ ...input, loading: true }), false);
    assert.equal(rules.shouldResumeFirstDiscovery({ ...input, error: new Error('offline') }), false);
    assert.equal(rules.shouldResumeFirstDiscovery({ ...input, verificationRequired: true }), false);
  }
  for (const style of ['companion', 'clever', 'adventurer']) {
    newAccount();
    await act();
    const offers = plain(profile().firstDiscoverySetup.choices);
    await act(); assert.deepEqual(profile().firstDiscoverySetup.choices, offers, 'Offers survive reopening');
    const choice = offers.find(item => item.style === style);
    const competing = offers.find(item => item.style !== style);
    await act({ type: 'select', breedId: choice.breedId });
    await act();
    assert.equal(profile().firstDiscoverySetup.selectedBreedId, choice.breedId, 'Highlighted choice survives reopening before confirmation');
    assert.equal(progress().length, 0, 'Highlighting grants no rewards');
    await Promise.all([act({ type: 'confirm', breedId: choice.breedId }), act({ type: 'confirm', breedId: competing.breedId })]);
    assert.equal(profile().trainerStyle, style);
    assert.equal(profile().firstDiscovery.breedId, choice.breedId, 'First confirmed choice is permanent');
    assert.equal(progress().length, 1);
    assert(progress()[0].unlockedCoats.includes(catalog[choice.breedId].coats[0].id));
    assert.equal(profile().firstDiscoverySetup.stage, 'first-reveal');
    const reveal = plain([...documents]); await act();
    assert.deepEqual(plain([...documents]), reveal, 'Reopening preserves first reveal and rewards');
    await act({ type: 'reveal-bonus' });
    if (style === 'companion') {
      const mysteryRounds = profile().firstDiscoverySetup.companionOffers;
      const ids = mysteryRounds.flatMap(round => round.breedIds);
      assert.equal(new Set(ids).size, 6); assert(!ids.includes(choice.breedId));
      ids.forEach(id => assert.equal(catalog[id].level, 1));
      for (let round = 0; round < 2; round++) {
        await Promise.all([act({ type: 'pick-companion', slot: 0, round }), act({ type: 'pick-companion', slot: 1, round })]);
        assert.equal(profile().firstDiscoverySetup.companionSelected.length, round + 1);
        assert.equal(profile().firstDiscoverySetup.stage, 'companion-reveal');
        assert.equal(progress().length, round + 2);
        const saved = plain(profile()); await act(); assert.deepEqual(profile(), saved, 'Resume preserves mystery reveal');
        await act({ type: 'next-companion', round: round + 1 });
      }
      assert.equal(progress().length, 3);
      progress().forEach(breed => assert.equal(breed.unlockedCoats.length, 1));
    } else if (style === 'clever') {
      assert.equal(progress()[0].unlockedCoats.length, 3);
      assert.equal(new Set(progress()[0].unlockedCoats).size, 3);
      assert.equal(profile().firstDiscoverySetup.bonusCoatIds.length, 2);
    } else {
      const ids = profile().adventurerBreedIds;
      assert.equal(ids.length, 3); assert.equal(new Set(ids).size, 3);
      ids.forEach(id => {
        assert(catalog[id].level > 1);
        assert(!documents.has(`users/player/breedProgress/${id}`), 'Adventurer does not discover bonus breeds');
        assert(rules.isQuizBreedEligible(catalog[id].level, 1, id, ids));
      });
      const other = Object.values(catalog).find(breed => breed.level > 1 && !ids.includes(breed.id));
      assert(!rules.isQuizBreedEligible(other.level, 1, other.id, ids));
      const saved = plain(ids); await act(); assert.deepEqual(profile().adventurerBreedIds, saved);
    }
    assert.equal(profile().firstDiscoverySetup.stage, 'bonus');
    const bonus = plain([...documents]); await act();
    assert.deepEqual(plain([...documents]), bonus, 'Reopening bonus does not finish setup');
    await act({ type: 'finish' });
    assert(!rules.needsFirstDiscovery(profile()));
    const completed = plain([...documents]);
    await act({ type: 'confirm', breedId: competing.breedId }); await act({ type: 'finish' });
    assert.deepEqual(plain([...documents]), completed, 'Completed setup cannot be replayed');
    assert.equal(profile().totalXP, 0); assert.equal(profile().highScore, 0); assert.equal(profile().bestStreak, 0);
    assert.equal(profile().recentQuizAnswerIds, undefined); assert.equal(profile().lastDailyQuizBonusDate, undefined);
    progress().forEach(breed => assert.equal(breed.timesCorrect, undefined, 'A grant is not a correct answer'));
  }
  // Existing accounts are untouched, including existing eligible tutorial users.
  for (const legacy of [{}, { onboarding: { eligible: true, hasCompletedGuidedTutorial: true } }, { onboarding: { firstDiscoveryVersion: 0, hasCompletedGuidedTutorial: true } }]) {
    documents.clear(); documents.set('users/player', legacy);
    documents.set('users/player/breedProgress/beagle', { discovered: true, unlockedCoats: ['existing'] });
    const before = plain([...documents]); await act();
    assert.deepEqual(plain([...documents]), before);
  }
  newAccount(); profile().onboarding.hasCompletedGuidedTutorial = false;
  await act(); assert.equal(profile().firstDiscoverySetup, undefined, 'Selection follows tutorial completion');
  newAccount(); offline = true;
  await assert.rejects(act(), /offline/); assert.equal(profile().firstDiscoverySetup, undefined); offline = false;
  await act(); const before = plain([...documents]);
  await assert.rejects(act({ type: 'confirm', breedId: 'invalid' })); assert.deepEqual(plain([...documents]), before);
  auth.currentUser = { uid: 'other' }; await assert.rejects(act(), /sign in/);
  console.log('First Discovery: starter pools, all bonuses, grants without XP, retry/concurrent taps, persisted resume, legacy exemptions, invalid/offline/auth states, and Adventurer eligibility passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
