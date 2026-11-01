const assert = require('node:assert/strict');
const { resolveDefaultCoat, buildTrainerCatalog } = require('../lib/default-coats');
const coats = [
  { breed_id: 'test', coat_id: 1, coat_name: 'test__black', color_name: 'Black', image_exists: true, img_filename: 'black.jpg' },
  { breed_id: 'test', coat_id: 2, coat_name: 'test__white', color_name: 'White', image_exists: true, img_filename: 'white.jpg' },
  { breed_id: 'other', coat_id: 3 },
];
const breed = { breed_id: 'test', breed_name: 'Test', class: 'sleuth', default_unlock_coat: 2, default_unlock_coat_name: 'Stale label' };
const config = { breeds: { test: { name: 'Test', class: 'companion', defaultCoatId: 1 } } };
assert.equal(buildTrainerCatalog([breed], coats, config, () => true).test.class, 'sleuth');
assert.equal(buildTrainerCatalog([breed], coats, { breeds: {} }, () => true).test.coats[0].order, 2, 'Live defaults apply to breeds outside bundled paths too');
assert.equal(buildTrainerCatalog([breed], coats, config, () => true, true).test.class, 'companion');
assert.equal(resolveDefaultCoat('test', breed, coats).coat_id, 2);
assert.equal(buildTrainerCatalog([breed], coats, config, () => true).test.coats[0].name, 'White');
assert.equal(buildTrainerCatalog([breed], coats, config, () => true, true).test.coats[0].order, 1);
assert.throws(() => buildTrainerCatalog([{ breed_id: 'test' }], coats, config, () => true), /not configured/);
assert.throws(() => resolveDefaultCoat('test', { default_unlock_coat: 3 }, coats), /invalid/);
assert.throws(() => resolveDefaultCoat('test', { default_unlock_coat: '2' }, coats), /not configured/);
assert.throws(() => resolveDefaultCoat('test', breed, [...coats, coats[1]]), /invalid/);
assert.throws(() => buildTrainerCatalog([breed], coats, config, f => f !== 'white.jpg'), /unavailable/);
assert.throws(() => buildTrainerCatalog([], coats, config, () => true), /missing/);
console.log('PASS: Firestore overrides bundled defaults, coat names resolve from coat records, offline fallback, invalid/missing/duplicate/cross-breed defaults and unavailable images.');
