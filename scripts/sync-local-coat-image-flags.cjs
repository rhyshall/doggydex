// Preview by default; --apply enables all six slots backed by bundled files.
// --reconcile also disables missing slots and applies reviewed AmStaff mappings.
// Neither mode infers arbitrary filename mappings.
// See docs/image-catalog.md for auditing, backup and release-order requirements.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const credentials = require(path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const slots = ['', '_two', '_three', '_four', '_five', '_six'];
const files = new Set(fs.readdirSync(path.join(root, 'img'), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name));
const assetSource = fs.readFileSync(path.join(root, 'lib/local-image-assets.js'), 'utf8');
const reconcile = process.argv.includes('--reconcile');
const correctedPrimary = {
  american_staffordshire_terrier__black: 'american_staffordshire_terrier_black_white.jpg',
  american_staffordshire_terrier__blue: 'american_staffordshire_terrier_blue_white.jpg',
  american_staffordshire_terrier__red: 'american_staffordshire_terrier_red_white.jpg',
};
async function main() {
  const apply = process.argv.includes('--apply');
  const snapshot = await db.collection('coats').get();
  const changes = [];
  for (const doc of snapshot.docs) {
    const data = doc.data();
    const patch = {};
    if (reconcile && correctedPrimary[doc.id]) {
      assert(files.has(correctedPrimary[doc.id]), `Missing replacement for ${doc.id}`);
      if (doc.id === 'american_staffordshire_terrier__red') {
        const alternate = 'american_staffordshire_terrier_red.jpg';
        if (files.has(alternate)) {
          assert(!files.has(data.img_two_filename) || data.img_two_filename === alternate, 'Red alternate slot already occupied');
          if (data.img_two_filename !== alternate) patch.img_two_filename = alternate;
        }
      }
      if (data.img_filename !== correctedPrimary[doc.id]) patch.img_filename = correctedPrimary[doc.id];
    }
    for (const suffix of slots) {
      const field = `img${suffix}_filename`;
      const flag = `image${suffix}_exists`;
      let filename = patch[field] || data[field];
      if (data.breed_id === 'anatolian_shepherd_dog' && typeof filename === 'string') {
        const candidate = filename.replace(/^anatolian_shepherd_dog_/, 'anatolian_shepherd_');
        if (files.has(candidate)) filename = candidate;
      }
      if (files.has(filename)) {
        assert(assetSource.includes(`require('../img/${filename}')`), `Unmapped asset: ${filename}`);
        assert(fs.statSync(path.join(root, 'img', filename)).size > 0, `Empty image: ${filename}`);
        if (filename !== data[field]) patch[field] = filename;
        if (data[flag] !== true) patch[flag] = true;
      } else if (reconcile && data[flag] !== false) {
        patch[flag] = false;
      }
    }
    if (Object.keys(patch).length) changes.push({ ref: doc.ref, before: data, patch });
  }
  if (apply && changes.length) {
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, `reports/local-image-flags-backup-${Date.now()}.json`), JSON.stringify(changes.map(c => ({ path: c.ref.path, before: c.before, patch: c.patch })), null, 2));
    for (let i = 0; i < changes.length; i += 200) {
      const chunk = changes.slice(i, i + 200);
      await db.runTransaction(async tx => {
        const current = await tx.getAll(...chunk.map(c => c.ref));
        current.forEach((doc, index) => assert.deepEqual(doc.data(), chunk[index].before, `Concurrent edit: ${doc.id}`));
        chunk.forEach(c => tx.update(c.ref, { ...c.patch, updated_at: FieldValue.serverTimestamp() }));
      });
    }
  }
  const saved = apply ? await db.collection('coats').get() : snapshot;
  if (apply) {
    const byId = new Map(saved.docs.map(d => [d.id, d.data()]));
    changes.forEach(c => Object.entries(c.patch).forEach(([field, value]) => assert.deepEqual(byId.get(c.ref.id)[field], value)));
  }
  const missingPrimary = saved.docs.filter(d => d.data().image_exists !== true).map(d => d.id);
  const newBreeds = saved.docs.filter(d => ['anatolian_shepherd_dog', 'azawakh', 'xoloitzcuintli', 'catahoula_leopard_dog'].includes(d.data().breed_id));
  if (apply) {
    assert.equal(newBreeds.length, 21);
    newBreeds.forEach(d => { assert.equal(d.data().image_exists, true); assert(files.has(d.data().img_filename)); });
  }
  console.log(JSON.stringify({ applied: apply, verified: apply, changedDocuments: changes.length, changes: changes.map(c => ({ id: c.ref.id, ...c.patch })), totalCoats: saved.size, missingPrimary, newBreedCoats: newBreeds.length }, null, 2));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.terminate());
