const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const rules = require('../lib/opening-discovery-rules');
const personalized = require('../lib/personalized-progression');
const { transitionOpeningDiscovery } = require('../lib/opening-discovery-state');
const baseTiers = require('../data/opening-breed-tiers.json');
const breedProgressRanks = require('../data/breed-progress-ranks.json');
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false, plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { if (path.node.declaration) path.replaceWith(path.node.declaration); else path.remove(); },
  } })] });
  const context = vm.createContext({ console, ...bindings });
  vm.runInContext(code, context);
  return context;
}
const plain = value => JSON.parse(JSON.stringify(value));
const documents = new Map();
const readBatches = [];
const merge = (old = {}, patch) => {
  const next = plain(old);
  for (const [key, value] of Object.entries(patch)) next[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(next[key], value) : plain(value);
  return next;
};
let offline = false;
let tail = Promise.resolve();
const firestore = {
  auth: { currentUser: { uid: 'player' } }, db: {}, doc: (_db, ...parts) => parts.join('/'), serverTimestamp: () => 'server-time',
  runTransaction: (_db, callback) => {
    const run = async () => {
      if (offline) throw Error('offline');
      async function attempt(commit) {
        const writes = [];
        const reads = [];
        readBatches.push(reads);
        const result = await callback({
          get: async key => { reads.push(key); assert.equal(writes.length, 0); return { data: () => documents.has(key) ? plain(documents.get(key)) : undefined }; },
          set: (key, value) => writes.push([key, plain(value)]),
        });
        if (commit) writes.forEach(([key, patch]) => documents.set(key, merge(documents.get(key), patch)));
        return result;
      }
      await attempt(false);
      return attempt(true);
    };
    const result = tail.then(run); tail = result.catch(() => {}); return result;
  },
};
const progression = load('lib/progression-store.js', { ...firestore, ...require('../lib/progression-rules'), ...personalized, breedProgressRanks });
const store = load('lib/opening-discovery-store.js', { ...firestore, transitionOpeningDiscovery, baseTiers, grantDiscoveryCoats: progression.grantDiscoveryCoats });
const catalogRules = load('lib/first-discovery-rules.js', { ...require('../lib/progression-rules') });
const bundled = require('../data/dog-breeds.json').breeds;
const raw = catalogRules.buildFirstDiscoveryCatalog(
  bundled.map(breed => ({ id: breed.breed_id, data: { breed_id: breed.breed_id, breed_name: breed.breed, progress_rank: breedProgressRanks[breed.breed_id] } })),
  bundled.flatMap(breed => breed.coats.map(coat => ({ id: coat.coat_name, data: coat }))), filename => fs.existsSync(`img/${filename}`),
);
const catalog = Object.fromEntries(Object.entries(raw).map(([id, breed]) => [id, { ...breed, tier: baseTiers.breeds[id] ?? null }]));
// Fill any image-filtered entries with bundled-image fixtures; these are not
// a claim to validate Firestore.
for (const id of bundled.map(breed => breed.breed_id)) {
  if (catalog[id]) continue;
  const filename = bundled.find(breed => breed.breed_id === id)?.coats.find(coat => fs.existsSync(`img/${coat.img_filename}`))?.img_filename;
  assert(filename, `${id} has a bundled image`);
  catalog[id] = { id, name: id.replaceAll('_', ' '), tier: baseTiers.breeds[id] ?? null, coats: [{ id: `${id}__fixture`, name: 'Fixture coat', filename }] };
}
assert.equal(Object.keys(catalog).length, bundled.length);
assert.deepEqual(Array.from({ length: 15 }, (_, i) => Object.values(baseTiers.breeds).filter(tier => tier === i + 1).length), [6,6,6,7,7,8,9,9,10,10,11,10,10,8,8]);
assert.equal(Object.keys(baseTiers.breeds).length, 125);
assert.equal(baseTiers.breeds.griffon_nivernais, 15);
assert.equal(baseTiers.breeds.canadian_eskimo, 14);
assert.equal(baseTiers.breeds.barbet, 13);
assert.equal(baseTiers.breeds.bolognese, 12);
for (const id of Object.values(rules.STARTER_POOL).flat()) assert(!baseTiers.breeds[id]);
const profile = () => documents.get('users/player');
const act = (type = 'prepare', extra = {}) => store.advanceOpeningDiscovery('player', catalog, { type, stage: profile().firstDiscoverySetup?.stage, round: profile().firstDiscoverySetup?.round, ...extra });
async function run() {
  for (const category of Object.keys(rules.STARTER_POOL)) {
    documents.clear();
    documents.set('users/player', { totalXP: 0, highScore: 0, weeklyHighScore: 0, onboarding: { firstDiscoveryVersion: 2, hasCompletedGuidedTutorial: true } });
    await act();
    assert.equal(profile().firstDiscoverySetup.choices.length, 12);
    const starter = rules.STARTER_POOL[category][3];
    assert(readBatches.slice(-2).every(reads => reads.length === 1), 'Preparing choices needs only the profile');
    await act('select', { breedId: starter });
    assert(readBatches.slice(-2).every(reads => reads.length === 1), 'Selecting a dog must not scan breed progress');
    const confirmation = { type: 'confirm', stage: 'choose', round: 0, breedId: starter };
    const confirmationStart = readBatches.length;
    await Promise.all([store.advanceOpeningDiscovery('player', catalog, confirmation), store.advanceOpeningDiscovery('player', catalog, confirmation)]);
    for (const reads of readBatches.slice(confirmationStart)) {
      assert.deepEqual(reads, ['users/player', `users/player/breedProgress/${starter}`], 'Confirm reads only the profile and the selected breed, even on retries');
    }
    assert.equal(profile().starterCategory, category);
    assert(profile().firstDiscovery.isFirstDog);
    assert.equal(personalized.getPersonalizedTier(starter, profile()), 1);
    assert.equal(personalized.getPersonalizedUnlockLevel(starter, profile()), 1);
    assert.equal(personalized.getPersonalizedRanks(profile())[starter], 1);
    assert.equal(profile().starterTierAssignments, undefined);
    await act('continue');
    let safety = 0;
    while (profile().firstDiscoverySetup.stage !== 'summary') {
      assert(safety++ < 30);
      const setup = profile().firstDiscoverySetup;
      assert.equal(profile().starterTierAssignments, undefined, 'No redistribution before final reveal');
      if (setup.stage === 'pick' || setup.stage === 'companion-pick') {
        await assert.rejects(act('pick', { slot: -1 }), /Choose an available/);
        if (setup.stage === 'companion-pick') await assert.rejects(act('pick', { slot: setup.selectedSlot }), /Choose an available/);
        const offers = plain(setup.offer);
        await act('prepare');
        assert.deepEqual(plain(profile().firstDiscoverySetup.offer), offers, 'Reload cannot reroll');
        if (setup.stage === 'pick') {
          const discovered = new Set(profile().openingDiscoveryBreedIds);
          assert.equal(new Set(offers.breedIds).size, 3);
          offers.breedIds.forEach(id => assert(!discovered.has(id) && !rules.getStarterCategory(id)));
          if (category === 'sleuth' && setup.round >= 6) assert(Number.isInteger(offers.clueSlot));
          else assert.equal(offers.clueSlot, null);
          if (category === 'adventurer' && setup.round === 7) offers.breedIds.forEach(id => assert(catalog[id].tier >= 7));
        }
        const slot = setup.stage === 'companion-pick' ? (setup.selectedSlot + 1) % 3 : 0;
        const action = { type: 'pick', stage: setup.stage, round: setup.round, slot };
        const unchosenProgress = offers.breedIds.map(id => plain(documents.get(`users/player/breedProgress/${id}`) || null));
        const before = profile().openingDiscoveryBreedIds.length;
        offline = true;
        await assert.rejects(store.advanceOpeningDiscovery('player', catalog, action), /offline/);
        assert.equal(profile().openingDiscoveryBreedIds.length, before);
        offline = false;
        await Promise.all([store.advanceOpeningDiscovery('player', catalog, action), store.advanceOpeningDiscovery('player', catalog, action)]);
        assert.equal(profile().openingDiscoveryBreedIds.length, before + 1, 'Repeated tap grants only once');
        const selected = offers.breedIds[slot];
        assert(documents.get(`users/player/breedProgress/${selected}`).discovered);
        if (setup.stage === 'pick') {
          assert.deepEqual(plain(profile().firstDiscoverySetup.offer), offers, 'Revealing keeps all three original offers');
          for (const id of offers.breedIds.filter(id => id !== selected)) {
            assert.deepEqual(plain(documents.get(`users/player/breedProgress/${id}`) || null), unchosenProgress[offers.breedIds.indexOf(id)], 'Reveal-only cards have no progression writes');
            assert(!documents.get(`users/player/breedProgress/${id}`)?.discovered, 'Reveal-only cards remain undiscovered');
            assert(!profile().openingDiscoveryBreedIds.includes(id), 'Reveal-only cards are not granted');
            assert(!personalized.getIndividuallyEligibleBreedIds(profile()).includes(id), 'Revealing does not grant quiz eligibility');
          }
        }
        assert(catalogRules.isQuizBreedEligible(personalized.getPersonalizedUnlockLevel(selected, profile()), 1, selected, personalized.getIndividuallyEligibleBreedIds(profile())));
      } else await act('continue');
    }
    assert.equal(profile().firstDiscoverySetup.discoveredTotal, category === 'companion' ? 11 : 10);
    assert.equal(new Set(profile().openingDiscoveryBreedIds).size, category === 'companion' ? 11 : 10);
    assert(profile().firstDiscoverySetup.bonusUsed);
    const assignments = plain(profile().starterTierAssignments);
    assert.equal(Object.keys(assignments).length, 11);
    assert.equal(assignments[starter], undefined);
    Object.values(assignments).forEach(tier => assert(tier >= 1 && tier <= 15));
    await act('prepare');
    await act('finish');
    await act('finish');
    assert.deepEqual(plain(profile().starterTierAssignments), assignments);
    assert.equal(profile().highScore, 0);
    assert.equal(profile().weeklyHighScore, 0);
    assert.equal(profile().totalXP, 0);
    assert.equal(Object.keys(personalized.getPersonalizedRanks(profile())).length, 137);
    assert.equal(progression.getTrainerRankUps(51, 52, profile())[0].allBreedsEligible, false);
  }
  const breedId = Object.keys(baseTiers.breeds).find(id => baseTiers.breeds[id] === 14);
  const peer = Object.keys(baseTiers.breeds).find(id => baseTiers.breeds[id] === 14 && id !== breedId);
  const futureDiscovery = personalized.getIndividuallyEligibleBreedIds(profile(), [{ breedId, discovered: true }]);
  assert(catalogRules.isQuizBreedEligible(personalized.getPersonalizedUnlockLevel(breedId, profile()), 1, breedId, futureDiscovery));
  assert(!catalogRules.isQuizBreedEligible(personalized.getPersonalizedUnlockLevel(peer, profile()), 1, peer, [breedId]));
  assert(catalogRules.isQuizBreedEligible(null, 1, 'first-dog', ['first-dog']));
  assert.deepEqual(personalized.getPersonalizedRanks({}), breedProgressRanks);
  await assert.rejects(store.advanceOpeningDiscovery('other', catalog), /sign in/);
  for (let tier = 1; tier <= 15; tier++) assert(Object.values(rules.assignUnchosenStarters('beagle', () => (tier - .5) / 15)).every(value => value === tier));
  const starter = 'german_shepherd';
  const fresh = { onboarding: { firstDiscoveryVersion: 2, hasCompletedGuidedTutorial: true }, firstDiscoverySetup: { stage: 'choose', round: 0, selections: [] } };
  let alreadyDiscovered = false;
  const parallelStore = load('lib/opening-discovery-store.js', { ...firestore, transitionOpeningDiscovery, baseTiers,
    grantDiscoveryCoats: progression.grantDiscoveryCoats,
    runTransaction: async (_db, callback) => {
      const reads = [];
      let resolveProfile;
      const result = callback({
        get: key => {
          reads.push(key);
          if (key === 'users/player') return new Promise(resolve => { resolveProfile = resolve; });
          return Promise.resolve({ data: () => alreadyDiscovered ? { discovered: true, unlockedCoats: ['existing-coat'] } : {} });
        },
        set() { assert(!alreadyDiscovered, 'An existing discovery must never be overwritten'); },
      });
      assert.deepEqual(reads, ['users/player', `users/player/breedProgress/${starter}`], 'The selected breed read starts without waiting for the profile read');
      resolveProfile({ data: () => fresh });
      return result;
    },
  });
  const action = { type: 'confirm', stage: 'choose', round: 0, breedId: starter };
  const confirmed = await parallelStore.advanceOpeningDiscovery('player', catalog, action);
  assert.equal(confirmed.firstDiscoverySetup.stage, 'first-reveal');
  alreadyDiscovered = true;
  await assert.rejects(parallelStore.advanceOpeningDiscovery('player', catalog, action), /no longer available/, 'Targeted reads still protect a breed already discovered on another device');
  console.log('First Dog performance: 137 → 2 reads per confirmation attempt, parallel profile/breed reads; selection and preparation use 1 read.');
  console.log(`Opening flow passed: ${bundled.length}-breed fixture with bundled images, all abilities, transaction retries, offline recovery, persistence, personalized tiers, individual eligibility, and unchanged scores.`);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
