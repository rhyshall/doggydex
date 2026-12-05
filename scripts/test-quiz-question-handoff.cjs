const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/quiz-question-images.js', 'utf8').replace('export async function', 'async function'), ctx);
const load = ctx.loadQuizQuestionImages;
const question = level => ({ targetIndex: 0, targetBreed: 'Beagle', choices: Array.from({ length: 4 }, (_, slot) => ({ id: `coat-${slot}`, uri: `${level}-${slot}`, images: [`${level}-${slot}`] })) });
let calls = [], builds = 0, fail = false;
const requests = new Map();
Object.assign(ctx, {
  notHereTutorialNeeded: false, notHereUnlockQuestion: { current: { remaining: 0 } },
  eligibleTier: require('../lib/trainer-path-rules').eligibleTier,
  catalogVariantMap: { Beagle: [{ breedId: 'beagle' }], Pug: [{ breedId: 'pug' }], Husky: [{ breedId: 'husky' }] },
  breedProgressRankByName: { Beagle: 1, Pug: 3, Husky: 3 },
  isQuizBreedEligible: (rank, level, id, owned) => rank <= level || owned.includes(id),
  useCallback: fn => fn, activeQuestion: {}, playerProgressLevel: 2, earlyBreedIds: [], ownedInRun: { current: [] },
  guidedMountedRef: { current: true }, streakSessionRef: { current: 1 }, preparingQuestionRef: { current: null }, preparedNextQuestionRef: { current: null },
  buildQuestion: ({ playerLevel, forceNotHere }) => { builds++; return { ...question(playerLevel), forced: forceNotHere }; },
  preloadQuestionImages: q => load(q, uri => {
    calls.push(uri);
    if (fail) return Promise.reject(Error('offline'));
    const request = deferred(); requests.set(uri, request); return request.promise;
  }),
});
const start = source.indexOf('    const prepareNextQuestion = useCallback(');
const end = source.indexOf('    // Every timeout owns its timers.', start);
vm.runInContext(source.slice(start, end), ctx);
const prepare = vm.runInContext('prepareNextQuestion', ctx);

(async () => {
  const first = prepare(2), shared = prepare(2);
  assert.equal(builds, 1); assert.equal(calls.length, 4, 'All four images start together; repeat requests share work');
  for (let slot = 0; slot < 3; slot++) requests.get(`2-${slot}`).resolve({ decoded: slot });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(ctx.preparedNextQuestionRef.current, null, 'Never publish a partially decoded question');
  requests.get('2-3').resolve({ decoded: 3 });
  const ready = await first;
  assert.equal(await shared, ready);
  assert(ready.choices.every(choice => choice.preloadedSource));
  assert.equal(await prepare(2), ready); assert.equal(calls.length, 4, 'The handoff reuses prefetch results');
  assert.equal(await prepare(1), ready, 'A different level in the same pool keeps decoded photos');
  ctx.ownedInRun.current = ['beagle'];
  assert.equal(await prepare(2), ready, 'Discovering an already eligible breed keeps decoded photos');
  ctx.earlyBreedIds = ['beagle', 'pug'];
  ctx.ownedInRun.current = ['pug'];
  const owned = prepare(2);
  for (let slot = 0; slot < 4; slot++) requests.get(`2-${slot}`).resolve({ decoded: slot });
  const ownedReady = await owned;
  const callsBeforeOwnershipRefresh = calls.length;
  ctx.earlyBreedIds = ['pug', 'beagle'];
  ctx.ownedInRun.current = ['beagle', 'pug'];
  assert.equal(await prepare(2), ownedReady);
  assert.equal(calls.length, callsBeforeOwnershipRefresh, 'Equivalent ownership snapshots must not reroll and decode another question');

  ctx.notHereUnlockQuestion.current.remaining = 2;
  const firstAfterUnlock = prepare(2);
  for (let slot = 0; slot < 4; slot++) requests.get(`5-${slot}`).resolve({ decoded: slot });
  assert.equal((await firstAfterUnlock).forced, true, 'Unlock replaces an already prepared ordinary question');
  assert.equal(ctx.notHereUnlockQuestion.current.remaining, 2, 'Preparation does not consume the introductory question');
  ctx.notHereUnlockQuestion.current.remaining = 0;

  ctx.activeQuestion = {};
  const old = prepare(2), nextLevel = prepare(3);
  for (let slot = 0; slot < 4; slot++) requests.get(`3-${slot}`).resolve({ decoded: slot });
  const promoted = await nextLevel;
  for (let slot = 0; slot < 4; slot++) requests.get(`2-${slot}`).resolve({ decoded: slot });
  assert.equal(await old, null); assert.equal(ctx.preparedNextQuestionRef.current, promoted, 'Late obsolete preloads cannot overwrite a tier-aware question');

  ctx.activeQuestion = {}; fail = true;
  assert.equal(await prepare(3), null); assert.equal(ctx.preparedNextQuestionRef.current, null);
  const buildsBeforeRetry = builds; fail = false;
  const retry = prepare(3);
  for (let slot = 0; slot < 4; slot++) requests.get(`3-${slot}`).resolve({ decoded: slot });
  assert.equal((await retry).choices.length, 4); assert.equal(builds, buildsBeforeRetry, 'Photo retry never rerolls answers or grants another reward');

  const fallback = question(4); fallback.choices[0].images.push('alternate-coat-photo');
  const loaded = await load(fallback, async uri => { if (uri === '4-0') throw Error('missing'); return { decoded: uri }; });
  assert.equal(loaded.choices[0].id, fallback.choices[0].id); assert.equal(loaded.choices[0].uri, 'alternate-coat-photo');
  await assert.rejects(load({ choices: [] }, async () => ({})));

  const styleStart = source.indexOf('  const dogGridStyle = useAnimatedStyle(');
  const styleEnd = source.indexOf('    const [timer,', styleStart);
  for (const offset of [6, 3, 0]) {
    const style = vm.runInNewContext(source.slice(styleStart, styleEnd) + '\ndogGridStyle', {
      useAnimatedStyle: fn => fn(), gridSlideX: { value: offset }, QUESTION_TRANSITION_DISTANCE: 6,
    });
    assert.equal(style.opacity, 1, 'The complete grid stays visible throughout the transition');
  }
  let tierChecks = 0, profileReads = 0;
  const tierContext = vm.createContext({
    getConfirmedTrainerProfile: undefined,
    getIndividuallyEligibleBreedIds: require('../lib/personalized-progression').getIndividuallyEligibleBreedIds,
    eligibleTier: require('../lib/trainer-path-rules').eligibleTier,
    useCallback: fn => fn, modern: true, auth: { currentUser: { uid: 'player' } }, lastTierCheckRef: { current: null },
    showLegacyTierUnlocks: async () => true, flushTrainerTiers: async () => { tierChecks++; return true; },
    getDoc: async () => { profileReads++; return { data: () => ({ ownedBreedIds: ['beagle'] }) }; },
    doc() {}, db: {}, ownedInRun: { current: [] }, setEarlyBreedIds() {},
    quizBreedMetadataRef: { current: [] }, setBreedProgressRankByName() {}, setPlayerProgressLevel() {},
    confirmedQuizUnlockLevel: require('../lib/quiz-tier-check').confirmedQuizUnlockLevel,
  });
  const tierStart = source.indexOf('  const showTierUnlocks = useCallback(');
  vm.runInContext(source.slice(tierStart, source.indexOf('  const onboarding =', tierStart)), tierContext);
  const showTiers = vm.runInContext('showTierUnlocks', tierContext);
  await showTiers({ level: 2 }); await showTiers({ level: 2 }); await showTiers({ level: 2 });
  assert.equal(tierChecks, 1); assert.equal(profileReads, 1, 'Ordinary answers reuse the reconciled tier state');
  await showTiers({ level: 3 }); await showTiers({ level: 3, isNewBreed: true });
  await showTiers({ level: 3, legendaryBreedIds: ['new-legendary'] });
  assert.equal(tierChecks, 4, 'Level changes and collection rewards still flush all pending tiers');
  await showTiers({ level: 4 });
  assert.equal(tierChecks, 4, 'A level increase within the same tier must not add network requests');
  const entranceStart = source.indexOf('  // Animate only after React commits');
  const entrance = source.slice(entranceStart, source.indexOf('  const goHomeWithSpinner', entranceStart));
  const next = { choices: [{}, {}, {}, {}] };
  let started = 0, finished = 0, complete;
  const presentation = {
    activeQuestion: {}, questionEntranceRef: { current: next },
    useLayoutEffect: fn => fn(), gameOverReduceMotion: false,
    gridSlideX: { value: 0 }, QUESTION_TRANSITION_DISTANCE: 6,
    QUESTION_TRANSITION_DURATION: 180, QUESTION_TRANSITION_EASING: null,
    finishQuestionEntrance: () => finished++, runOnJS: fn => fn,
    withTiming: (value, options, callback) => { started++; complete = callback; return value; },
  };
  vm.runInNewContext(entrance, presentation);
  assert.equal(started, 0, 'Do not animate the outgoing question before the new question commits');
  presentation.activeQuestion = next;
  vm.runInNewContext(entrance, presentation);
  assert.equal(started, 1); assert.equal(finished, 0, 'Keep answers blocked until entrance finishes');
  complete(true); assert.equal(finished, 1);
  vm.runInNewContext(entrance, presentation);
  assert.equal(started, 1, 'Unrelated renders cannot replay the entrance');
  presentation.questionEntranceRef.current = next;
  presentation.gameOverReduceMotion = true;
  vm.runInNewContext(entrance, presentation);
  assert.equal(started, 1); assert.equal(finished, 2, 'Reduced motion swaps immediately without an invisible animation delay');
  console.log('Question handoff: parallel decoding, four-image readiness, stale cancellation, retry, opaque grid, post-commit entrance and reduced motion passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
