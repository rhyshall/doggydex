const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { buildTrainerCatalog } = require('../lib/default-coats');
let reads = 0;
const breeds = Array.from({ length: 141 }, (_, i) => ({ breed_id: `dog${i}`, class: 'companion', default_unlock_coat: 1 }));
const coats = breeds.flatMap(b => Array.from({ length: 4 }, (_, i) => ({ get breed_id() { reads++; return b.breed_id; }, coat_id: i + 1, image_exists: true, img_filename: `${b.breed_id}-${i}.jpg` })));
const catalog = buildTrainerCatalog(breeds, coats, { breeds: {} }, () => true);
assert.equal(Object.keys(catalog).length, 141);
assert(reads <= coats.length * 5, `Coat inspection stays linear: ${reads} reads`);
let requests = 0, fail = false, now = 0;
const c = vm.createContext({ auth: { currentUser: { uid: 'a' } }, db: {}, collection: (_, name) => name,
  Date: { now: () => now },
  getDocsFromServer: async () => { requests++; if (fail) throw Error('network'); return { docs: [] }; },
  buildTrainerCatalog: () => ({}), config: {}, getLocalImgAsset() {},
});
const source = fs.readFileSync('lib/trainer-path-store.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
// Exercise the real shared public-catalog cache, not a replacement fetch stub.
vm.runInContext(fs.readFileSync('lib/catalog-snapshots.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), c);
vm.runInContext(source + '\nconfigurationPromise = Promise.resolve();', c);
async function run() {
  const first = c.loadTrainerPathCatalog(), second = c.loadTrainerPathCatalog();
  assert.equal(first, second, 'Concurrent callers share their request');
  await Promise.all([first, second]); assert.equal(requests, 2);
  await c.loadTrainerPathCatalog(); assert.equal(requests, 2, 'Public catalog stays cached for one minute');
  now = 60000;
  await c.loadTrainerPathCatalog(); assert.equal(requests, 4, 'Expired entries refresh from Firestore');
  now = 120000;
  fail = true; await assert.rejects(c.loadTrainerPathCatalog());
  fail = false; await c.loadTrainerPathCatalog();
  assert.equal(requests, 8, 'Failed entries are evicted so the next request retries both collections');
  const userA = c.loadTrainerPathCatalog(); c.auth.currentUser = { uid: 'b' };
  assert.notEqual(userA, c.loadTrainerPathCatalog(), 'In-flight requests are isolated per account');
  await userA;
  console.log(`PASS: ${coats.length} coats indexed in ${reads} identity reads; catalog requests coalesced, refreshed, retried and isolated by account.`);
}
run().catch(e => { console.error(e); process.exitCode = 1; });
