const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('app/leaderboards.jsx', 'utf8');
let state = null, dependencies, cleanup;
const subscriptions = [];
const auth = { currentUser: { uid: 'player' } };
const context = vm.createContext({
  auth, db: {},
  doc: (_, collection, uid) => ({ collection, uid }),
  useState: () => [state, value => { state = value; }],
  useEffect: (effect, next) => {
    if (dependencies && next.every((value, i) => value === dependencies[i])) return;
    cleanup?.();
    dependencies = next;
    cleanup = effect();
  },
  onSnapshot: (ref, next, error) => {
    const subscription = { ref, next, error, stopped: false };
    subscriptions.push(subscription);
    return () => { subscription.stopped = true; };
  },
  loadPublicTrainer: () => ({ then: next => { subscriptions.push({ next: snapshot => next({ profile: snapshot.data() }) }); return { catch() {} }; } }),
  resolveProfilePhotoURL: profile => profile.photoURL || null,
});
vm.runInContext(source.slice(source.indexOf('function useLeaderboardIdentity('), source.indexOf('function LeaderboardRow(')), context);
const record = { uid: 'player', username: 'OldName', photoURL: 'old-photo', value: 90, rank: 2, totalXP: 800 };
const render = (entry = record) => context.useLeaderboardIdentity(entry);
assert.equal(render().username, 'OldName', 'Record is available while profile loads');
const first = subscriptions[0];
assert.equal(first.ref.collection, 'users');
first.next({ data: () => ({ username: 'NewName', totalXP: 99999, rank: 1, photoURL: 'new-photo' }) });
let result = render();
assert.equal(result.username, 'NewName', 'Rename appears without a new quiz or score fetch');
assert.equal(result.photoURL, 'new-photo');
assert.equal(result.value, 90);
assert.equal(result.rank, 2);
assert.equal(result.totalXP, 800, 'Profile updates cannot change competitive metrics');
first.next({ data: () => ({ username: 'RenamedAgain' }) });
assert.equal(render().username, 'RenamedAgain', 'Mounted rows receive subsequent renames');
assert.equal(render().photoURL, null, 'Removing a profile photo clears the old image');
first.error(new Error('Offline'));
assert.equal(render().username, 'OldName', 'Profile failure preserves the leaderboard record');
first.next({ data: () => undefined });
assert.equal(render().username, 'OldName', 'Missing profile preserves the record');
first.next({ data: () => ({ username: 'NewName' }) });
const other = { ...record, uid: 'other', username: 'Other' };
assert.equal(render(other).username, 'Other', 'Recycled rows never show the previous profile');
assert(first.stopped);
first.next({ data: () => ({ username: 'LateUpdate' }) });
assert.equal(render(other).username, 'Other', 'Late callbacks from removed listeners are ignored');
const second = subscriptions.at(-1);
second.next({ data: () => ({ username: 'UpdatedOther' }) });
assert.equal(render(other).username, 'UpdatedOther');
auth.currentUser = null;
assert.equal(render(other).username, 'Other', 'Signing out clears profile identity');
second.next({ data: () => ({ username: 'LateOther' }) });
assert.equal(render(other).username, 'Other', 'Late public responses cannot restore signed-out identity');
cleanup?.();
console.log('PASS: live leaderboard renames, immutable scores/ranks, profile fallback, row reuse and listener cleanup');
