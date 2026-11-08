const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
const start = source.indexOf('  // Reveal profile progress');
const effect = source.slice(start, source.indexOf('  useFocusEffect(', start));
const state = {}, routes = [];
const context = {
  recentDiscoveriesByUser: new Map(),
  account: { user: { uid: 'one' }, profile: null, loading: true, error: null },
  auth: { currentUser: { uid: 'one' } }, displayedProfileUid: { current: null },
  router: { replace: route => routes.push(route) }, useEffect: fn => fn(),
  requiresEmailVerification: () => false, hasUsername: name => Boolean(name),
  resolveProfilePhotoURL: profile => profile.photoURL || null,
  finishSignInTransition: () => { state.handoff = true; },
};
for (const [, name] of effect.matchAll(/\b(set\w+)\(/g)) context[name] = value => { state[name] = value; };
vm.createContext(context);
const render = () => vm.runInContext(effect, context);
render();
assert.equal(state.setIsHomeLoading, true);
context.account = { ...context.account, loading: false, profile: { username: 'Scout', totalXP: 1800 } };
render();
assert.equal(state.setTotalXP, 1800);
assert.equal(state.setIsHomeLoading, false, 'Profile readiness does not depend on collection or catalog requests');
assert.equal(state.setVerifiedUsernameUid, 'one');
assert.equal(state.handoff, true);
context.account.profile = { username: 'Scout', totalXP: 1820 }; render();
assert.equal(state.setTotalXP, 1820, 'Live XP updates without a focus refresh');
context.auth.currentUser = { uid: 'two' }; render();
assert.equal(state.setTotalXP, 1820, 'A late snapshot from the previous account is ignored');
context.account = { user: { uid: 'two' }, profile: null, loading: true }; render();
assert.equal(state.setTotalXP, 0);
assert.equal(state.setVerifiedUsernameUid, null);
assert.equal(state.setIsHomeLoading, true, 'Another account stays behind the loading screen until its profile arrives');
context.account = { ...context.account, loading: false, error: Error('offline') }; render();
assert.equal(state.setIsHomeLoading, false, 'An error can expose Retry rather than a permanent loading overlay');
assert(!source.includes('await upsertUserProfile'));
assert(!source.includes('await setDoc'));
assert(!source.includes('getUserProfileUsername'));
console.log('PASS: profile-first startup, live XP, independent catalog loading, account isolation and retry state');
