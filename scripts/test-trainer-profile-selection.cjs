const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
// Exercise the provider's actual selection expression during auth transitions.
const source = fs.readFileSync('components/trainer-path-provider.jsx', 'utf8');
const expression = source.match(/const profile = ([^\n]+);/)[1];
const select = (saved, account) => vm.runInNewContext(expression, { saved, account });
const current = { trainerPathState: { revision: 2 } };
const newer = { trainerPathState: { revision: 3 } };
assert.equal(select(null, { user: null, profile: null }), null);
assert.equal(select(null, { user: { uid: 'a' }, profile: null }), null);
assert.equal(select(null, { user: { uid: 'a' }, profile: current }), current);
assert.equal(select({ uid: 'a', profile: null }, { user: { uid: 'a' }, profile: current }), current);
assert.equal(select({ uid: 'a', profile: newer }, { user: { uid: 'a' }, profile: current }), newer);
assert.equal(select({ uid: 'a', profile: current }, { user: { uid: 'a' }, profile: newer }), newer);
assert.equal(select({ uid: 'a', profile: newer }, { user: { uid: 'b' }, profile: current }), current);
assert.equal(select({ uid: 'a', profile: newer }, { user: null, profile: null }), null);
console.log('PASS: loading, signed-out, missing saved profile, account switches and revision selection.');
