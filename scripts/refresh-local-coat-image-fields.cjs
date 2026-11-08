// Refresh all six image slots in the bundled catalog from live Firestore.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const credentials = require(path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
async function main() {
  const snapshot = await db.collection('coats').get();
  const byId = new Map(snapshot.docs.map(doc => [doc.data().coat_id, doc.data()]));
  const filename = path.join(root, 'data/dog-breeds.json');
  const catalog = JSON.parse(fs.readFileSync(filename, 'utf8'));
  let changed = 0;
  for (const breed of catalog.breeds) for (const coat of breed.coats || []) {
    const live = byId.get(coat.coat_id);
    assert.ok(live, `Missing live coat ${coat.coat_id}`);
    assert.equal(live.breed_id, coat.breed_id);
    for (const suffix of ['', '_two', '_three', '_four', '_five', '_six']) {
      for (const field of [`img${suffix}_filename`, `image${suffix}_exists`]) {
        if (live[field] !== undefined && coat[field] !== live[field]) {
          coat[field] = live[field];
          changed++;
        }
      }
    }
  }
  fs.writeFileSync(filename, JSON.stringify(catalog, null, 2) + '\n');
  console.log(`Refreshed ${changed} local image fields from ${snapshot.size} live coats.`);
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.terminate());
