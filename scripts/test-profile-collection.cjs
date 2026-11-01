const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
let state = { loading: true }, effect, authChanged, receive, fail;
const paths = [];
const catalog = require('../data/dog-breeds.json');
const context = vm.createContext({
  catalog, auth: {}, db: {},
  useState: () => [state, value => { state = value; }],
  useEffect: callback => { effect = callback; },
  onAuthStateChanged: (_, callback) => { authChanged = callback; return () => {}; },
  collection: (_, ...parts) => parts.join('/'),
  onSnapshot: (path, callback, error) => { paths.push(path); receive = callback; fail = error; return () => {}; },
});
vm.runInContext(fs.readFileSync('hooks/use-profile-collection.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function', 'function'), context);
context.useProfileCollection('other');
const cleanup = effect(); authChanged({ uid: 'self' });
assert.deepEqual(paths, ['users/other/breedProgress']);
receive({ docs: [{ id: 'labrador_retriever', data: () => ({ completed: true, unlockedCoats: ['labrador_retriever__black', 'labrador_retriever__black', 'unknown'] }) }, { id: 'beagle', data: () => ({ discovered: true, completed: false }) }] });
assert.equal(context.useProfileCollection('other').complete, 1);
assert.equal(state.total, catalog.breeds.length);
assert.equal(state.discovered, 2);
assert.equal(state.coats, 1, "Count unique catalog coats only");
assert.ok(Math.abs(state.percentage - 100 / catalog.breeds.length) < 1e-10, 'Completion percentage tolerates floating-point rounding');
assert.equal(context.useProfileCollection('different').loading, true, 'Never show another target’s stale totals');
fail({ code: 'permission-denied' });
assert.equal(state.unavailable, true);
assert.equal(state.complete, undefined, 'Private collections do not appear empty');
const stale = receive; authChanged(null);
stale({ docs: [] }); assert.equal(state.unavailable, true, 'Sign-out invalidates late snapshots');
cleanup();
console.log('Profile collections: target isolation, completed counts, permission denial and sign-out passed.');
