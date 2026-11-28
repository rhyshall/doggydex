const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

function loadSource(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [() => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportNamedDeclaration(p) { if (p.node.declaration) p.replaceWith(p.node.declaration); else p.remove(); },
    } })],
  });
  const context = vm.createContext({ console, ...bindings });
  vm.runInContext(code, context);
  return context;
}
const rules = loadSource('lib/onboarding-rules.js', {});
const { canShowTutorial, hasGameplayHistory } = rules;
assert.equal(rules.initialOnboardingState({ profileExists: false }).firstDiscoveryVersion, 3);
assert.equal(rules.shouldOfferGuidedTutorial(rules.initialOnboardingState({ profileExists: false })), false);
// The remaining suite covers resumed legacy tutorial accounts.
const initialOnboardingState = options => { const value = rules.initialOnboardingState(options); return { ...value, firstDiscoveryVersion: value.firstDiscoveryVersion === 3 ? 2 : value.firstDiscoveryVersion }; };
const documents = new Map();
const snapshot = (key) => ({ exists: () => documents.has(key), data: () => structuredClone(documents.get(key)) });
const merge = (old = {}, patch) => Object.fromEntries([...new Set([...Object.keys(old), ...Object.keys(patch)])].map((key) => [key,
  patch[key] && typeof patch[key] === 'object' && !Array.isArray(patch[key]) ? merge(old[key], patch[key]) : (key in patch ? patch[key] : old[key]),
]));
let failReads = false;
let transactionTail = Promise.resolve();
const firestore = {
  db: {},
  doc: (_db, ...parts) => parts.join('/'),
  collection: (_db, ...parts) => parts.join('/'),
  limit: (count) => ({ count }),
  where: (key, operator, value) => ({ key, value }),
  query: (path, ...constraints) => ({ path, constraints }),
  serverTimestamp: () => 'server-time',
  setDoc: async (key, patch) => { documents.set(key, merge(documents.get(key), patch)); },
  getDocFromServer: async (key) => { if (failReads) throw Error('offline'); return snapshot(key); },
  getDocsFromServer: async ({ path, constraints }) => {
    if (failReads) throw Error('offline');
    return { empty: ![...documents].some(([key, data]) => key.startsWith(path + '/') && constraints.every(c => !c.key || data[c.key] === c.value)) };
  },
  runTransaction: (_db, callback) => {
    const run = async () => {
      const attempt = async (commit) => {
        const writes = [];
        const result = await callback({ get: async (key) => snapshot(key), set: (key, patch) => writes.push([key, patch]) });
        if (commit) for (const [key, patch] of writes) documents.set(key, merge(documents.get(key), patch));
        return result;
      };
      await attempt(false); // Firestore may retry a transaction callback.
      return attempt(true);
    };
    const result = transactionTail.then(run);
    transactionTail = result.catch(() => {});
    return result;
  },
};
const store = loadSource('lib/user-store.js', { ...firestore, initialOnboardingState, canShowTutorial, guidedTutorialProgressPatch: rules.guidedTutorialProgressPatch, ONBOARDING_VERSION: 1 });

function testUserOnboardingRender() {
  let cachedResult = null;
  const hook = loadSource('hooks/use-user-onboarding.js', {
    useState: () => [cachedResult, () => {}],
    useEffect: () => {},
  });
  assert.equal(hook.useUserOnboarding(undefined), null, 'auth loading must render safely');
  assert.equal(hook.useUserOnboarding(null), null, 'signed-out initial render must be safe');
  assert.equal(hook.useUserOnboarding({ uid: 'first' }), null, 'profile loading returns no onboarding');
  const state = { hasSeenWelcome: true };
  cachedResult = { uid: 'first', state };
  assert.equal(hook.useUserOnboarding({ uid: 'first' }), state);
  assert.equal(hook.useUserOnboarding({ uid: 'second' }), null, 'account switch hides previous profile immediately');
  assert.equal(hook.useUserOnboarding(null), null, 'sign-out hides cached profile');
  cachedResult = null;
  assert.equal(hook.useUserOnboarding(null), null, 'signed-out render after effect reset must be safe');
}

async function testProfiles() {
  await store.initializeUserOnboarding({ uid: 'guided' });
  let guidedProfile = documents.get('users/guided');
  assert.equal(guidedProfile.totalXP, 0, 'New onboarding-only accounts have explicit progress');
  assert.equal(guidedProfile.level, 1);
  assert.equal(rules.shouldOfferGuidedTutorial(guidedProfile.onboarding), true);
  await store.claimUserTutorial('guided', 'hasSeenWelcome');
  assert.equal(rules.shouldOfferGuidedTutorial(documents.get('users/guided').onboarding), true, 'Explore first must keep tutorial available');
  await store.saveGuidedTutorialProgress('guided', 1);
  await store.saveGuidedTutorialProgress('guided', 2);
  await store.saveGuidedTutorialProgress('guided', 1);
  guidedProfile = documents.get('users/guided');
  assert.equal(guidedProfile.onboarding.guidedTutorialCorrectAnswers, 2, 'resume checkpoint cannot regress across devices');
  assert.equal(guidedProfile.onboarding.hasSeenDiscoveryTutorial, true);
  await store.saveGuidedTutorialProgress('guided', 3);
  guidedProfile = documents.get('users/guided');
  assert.equal(rules.shouldOfferGuidedTutorial(guidedProfile.onboarding), false);
  assert.equal(guidedProfile.onboarding.hasCompletedFirstQuiz, false, 'practice is not a real quiz completion');
  assert.equal(guidedProfile.totalXP, 0, 'practice awards no permanent XP');
  assert.equal(guidedProfile.highScore, undefined, 'practice saves no score');
  assert.equal(guidedProfile.onboarding.hasSeenLivesTutorial, false, 'real lives mechanic has not occurred');
  assert.equal(guidedProfile.onboarding.hasSeenStreakTutorial, true);
  assert.equal(rules.shouldOfferGuidedTutorial(initialOnboardingState({ profileExists: true })), false, 'existing users remain exempt');
  await assert.rejects(store.saveGuidedTutorialProgress('guided', 4));
  const started = await store.initializeUserOnboarding({ uid: 'early-exit' });
  assert.equal(rules.shouldShowFirstQuizCta(started), true);
  await store.markFirstQuizStarted('early-exit');
  await store.markFirstQuizStarted('early-exit');
  const afterExit = await store.initializeUserOnboarding({ uid: 'early-exit' });
  assert.equal(rules.shouldShowFirstQuizCta(afterExit), false, 'exiting without answers restores Play Quiz across sessions');
  assert.equal(afterExit.hasCompletedFirstQuiz, false, 'starting does not complete the tutorial');
  assert.equal(canShowTutorial(afterExit, 'hasSeenXpTutorial'), true, 'unseen tutorial moments remain available');
  assert.equal(rules.shouldShowFirstQuizCta({ ...started, hasStartedFirstQuiz: undefined, hasSeenQuestionTutorial: true }), false, 'older interrupted runs restore Play Quiz');
  assert.equal(rules.shouldShowFirstQuizCta(initialOnboardingState({ profileExists: true })), false);
  const home = {
    uid: 'welcome-redirect', verifiedUsernameUid: null, isFocused: true,
    isLoading: false, isLaunchingQuiz: false,
    onboarding: await store.initializeUserOnboarding({ uid: 'welcome-redirect' }),
  };
  assert.equal(rules.canShowHomeWelcome(home), false, 'finishing Home loading before username setup must not consume welcome');
  home.verifiedUsernameUid = home.uid;
  assert.equal(rules.canShowHomeWelcome({ ...home, isFocused: false }), false, 'background Home cannot claim welcome');
  assert.equal(rules.canShowHomeWelcome({ ...home, isLoading: true }), false);
  assert.equal(rules.canShowHomeWelcome({ ...home, uid: 'another-account' }), false, 'username verification belongs to current account');
  assert.equal(rules.canShowHomeWelcome(home), true, 'return from username setup allows welcome');
  assert.equal(await store.claimUserTutorial(home.uid, 'hasSeenWelcome'), true);
  home.onboarding = await store.initializeUserOnboarding({ uid: home.uid });
  assert.equal(rules.canShowHomeWelcome(home), false, 'subsequent visits do not replay welcome');
  assert.equal((await store.initializeUserOnboarding({ uid: 'fresh' })).eligible, true);
  const fresh = documents.get('users/fresh').onboarding;
  assert.equal(fresh.hasSeenWelcome, false);
  assert.equal(fresh.hasCompletedFirstQuiz, false);
  for (const [uid, data] of Object.entries({ empty: {}, xp: { totalXP: 100 }, zeroScore: { weeklyScoreWeek: '2026-09-14', weeklyHighScore: 0 } })) {
    documents.set(`users/${uid}`, data);
    assert.equal((await store.initializeUserOnboarding({ uid })).eligible, false, `old ${uid} profile must not enroll`);
    assert.equal(documents.get(`users/${uid}`).onboarding.hasCompletedFirstQuiz, true);
  }
  for (const legacy of ['userProgress', 'breedProgress', 'user_coats', 'user_breed_badges']) {
    const uid = `legacy-${legacy}`;
    const key = legacy === 'breedProgress' ? `users/${uid}/breedProgress/beagle` : legacy === 'userProgress' ? `userProgress/${uid}` : `${legacy}/record`;
    documents.set(key, { user_id: uid });
    assert.equal((await store.initializeUserOnboarding({ uid })).eligible, false, legacy);
  }
  failReads = true;
  await assert.rejects(store.initializeUserOnboarding({ uid: 'offline' }), /offline/);
  assert.equal(documents.has('users/offline'), false, 'failed read cannot create new-player defaults');
  failReads = false;
  const claims = await Promise.all([store.claimUserTutorial('fresh', 'hasSeenWelcome'), store.claimUserTutorial('fresh', 'hasSeenWelcome')]);
  assert.equal(claims.filter(Boolean).length, 1, 'two devices must only show one welcome');
  await Promise.all([store.claimUserTutorial('fresh', 'hasSeenXpTutorial'), store.claimUserTutorial('fresh', 'hasSeenDiscoveryTutorial')]);
  const resumed = await store.initializeUserOnboarding({ uid: 'fresh' });
  assert.equal(resumed.hasSeenXpTutorial, true);
  assert.equal(resumed.hasSeenDiscoveryTutorial, true);
  assert.equal(resumed.hasSeenLivesTutorial, false);
  assert.equal(resumed.hasCompletedFirstQuiz, false, 'interrupted first quiz remains incomplete');
  assert.equal(await store.claimUserTutorial('fresh', 'unknownFlag'), false);
  await store.completeFirstQuizOnboarding('fresh');
  assert.equal(await store.claimUserTutorial('fresh', 'hasSeenLivesTutorial'), false, 'completed quiz does not replay first-quiz teaching');
  assert.equal(await store.claimUserTutorial('fresh', 'hasSeenRankTutorial'), true, 'rank guidance can occur later');
  assert.equal(await store.claimUserTutorial('empty', 'hasSeenWelcome'), false);
  await store.initializeUserOnboarding({ uid: 'other' });
  assert.equal(await store.claimUserTutorial('other', 'hasSeenWelcome'), true, 'flags are account-scoped');
  assert.equal(hasGameplayHistory({ lastQuizCompletedAt: 'time', totalXP: 0 }), true);
  assert.equal(initialOnboardingState({ profileExists: false, profile: { totalXP: 50 } }).eligible, false);

  const progression = loadSource('lib/progression-store.js', { currentTrainerQuiz: () => null, ...firestore, breedProgressRanks: {}, ...require('../lib/progression-rules'), ...require('../lib/personalized-progression') });
  await store.initializeUserOnboarding({ uid: 'zero-point-finish' });
  await store.claimUserTutorial('zero-point-finish', 'hasSeenXpTutorial');
  await progression.awardDailyQuizCompletion('zero-point-finish', new Date('2026-09-20T12:00:00Z'));
  const completed = documents.get('users/zero-point-finish');
  assert.equal(completed.onboarding.hasCompletedFirstQuiz, true);
  assert.equal(completed.onboarding.hasSeenXpTutorial, true, 'completion must preserve other flags');
  assert.equal(completed.totalXP, 25, 'onboarding must not change the existing daily reward');
  await progression.awardDailyQuizCompletion('zero-point-finish', new Date('2026-09-20T12:00:00Z'));
  assert.equal(documents.get('users/zero-point-finish').totalXP, 25, 'daily award remains idempotent');
}

// Run the actual tutorial hook with controlled React effects and timers to
// exercise overlay ordering, session interruption and account switching.
async function testTutorialQueue() {
  let slots = [], cursor = 0, dirty = false, effects = [], nextTimer = 1;
  const timers = new Map();
  let props = { uid: 'quiz-user', onboarding: initialOnboardingState({ profileExists: false }), blocked: true, ended: false };
  let api, claims = [], pendingClaim = null;
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { value: initial }; return [slots[i].value, value => { const next = typeof value === 'function' ? value(slots[i].value) : value; if (!Object.is(next, slots[i].value)) { slots[i].value = next; dirty = true; } }]; },
    useRef(value) { const i = cursor++; return slots[i] ||= { current: value }; },
    useCallback(fn, deps) { const i = cursor++; if (!same(slots[i]?.deps, deps)) slots[i] = { deps, fn }; return slots[i].fn; },
    useEffect(fn, deps) { const i = cursor++; if (!same(slots[i]?.deps, deps)) { const previous = slots[i]; slots[i] = { deps, cleanup: previous?.cleanup }; effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = fn(); }); } },
  };
  const hook = loadSource('hooks/use-quiz-tutorial.js', {
    ...react, canShowTutorial,
    AccessibilityInfo: { isScreenReaderEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
    setTimeout: (fn, delay) => { const id = nextTimer++; timers.set(id, { fn, delay }); return id; },
    clearTimeout: (id) => timers.delete(id),
    claimUserTutorial: async (uid, flag) => { claims.push({ uid, flag }); if (pendingClaim) return pendingClaim; return true; },
  });
  async function flush() {
    for (let i = 0; i < 20; i++) {
      if (i === 0 || dirty) { dirty = false; cursor = 0; api = hook.useQuizTutorial(props); const pending = effects; effects = []; pending.forEach(fn => fn()); }
      await Promise.resolve();
    }
  }
  async function fireShortTimers() { for (const [id, t] of [...timers]) if (t.delay < 1000) { timers.delete(id); t.fn(); } await flush(); }
  await flush();
  api.request('hasSeenXpTutorial', 850);
  api.request('hasSeenXpTutorial', 850);
  await fireShortTimers();
  assert.equal(claims.length, 0, 'existing reward animation blocks tutorial claims');
  props.blocked = false;
  await flush();
  assert.equal(api.active, 'hasSeenXpTutorial');
  assert.equal(claims.length, 1, 'duplicate event queues one hint');
  api.request('hasSeenDiscoveryTutorial'); await fireShortTimers();
  assert.equal(api.active, 'hasSeenXpTutorial', 'hints never overlap');
  api.dismiss(); await flush();
  assert.equal(api.active, 'hasSeenDiscoveryTutorial');
  props.blocked = true; await flush();
  assert.equal(api.active, null, 'exit/reward overlays hide tutorial');
  props.blocked = false; await flush();
  assert.equal(api.active, 'hasSeenDiscoveryTutorial', 'same hint resumes without another claim');
  props.ended = true; await flush();
  assert.equal(api.active, null);
  props.onboarding.hasCompletedFirstQuiz = true;
  api.request('hasSeenRankTutorial'); await fireShortTimers();
  assert.equal(api.active, 'hasSeenRankTutorial');
  api.dismiss(); await flush();
  props = { uid: 'second-user', onboarding: initialOnboardingState({ profileExists: false }), blocked: false, ended: false };
  await flush();
  let resolveClaim;
  pendingClaim = new Promise(resolve => { resolveClaim = resolve; });
  api.request('hasSeenLivesTutorial'); await fireShortTimers();
  props.uid = 'third-user'; await flush();
  resolveClaim(true); await flush();
  assert.equal(api.active, null, 'late claim cannot leak across account switches');
  assert.equal(timers.size, 0, 'account change clears pending timers');
  api.request('hasSeenLivesTutorial'); await fireShortTimers();
  assert.equal(api.active, 'hasSeenLivesTutorial');
  assert.equal(timers.size, 0, 'life reminder must not schedule automatic dismissal');
  props.blocked = true; await flush();
  props.blocked = false; await flush();
  assert.equal(api.active, 'hasSeenLivesTutorial', 'life reminder survives temporary overlays');
  assert.equal(timers.size, 0, 'resuming life reminder must not start a dismissal timer');
  api.dismiss(); await flush();
  assert.equal(api.active, null, 'Continue dismisses the life reminder');
  slots.forEach(slot => slot?.cleanup?.());
}

(async () => {
  testUserOnboardingRender();
  await testProfiles();
  await testTutorialQueue();
  console.log('Onboarding passed: new/existing/legacy migration, offline safety, concurrent devices, interrupted sessions, account isolation, zero-score completion, XP preservation, tutorial sequencing and later rank guidance.');
})().catch(error => { console.error(error); process.exitCode = 1; });
