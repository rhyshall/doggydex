// Preview by default. --apply updates only default-coat fields, with a backup.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { resolveDefaultCoat } = require('../lib/default-coats');
const config = require('../data/trainer-paths-v3.json');
const root = path.resolve(__dirname, '..');
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    const [breeds, coatsSnapshot] = await Promise.all([db.collection('breeds').get(), db.collection('coats').get()]);
    const coats = coatsSnapshot.docs.map(d => d.data());
    const changes = breeds.docs.map(d => {
      const b = d.data(), id = b.breed_id || d.id;
      const candidates = coats.filter(c => c.breed_id === id).sort((a, b) => a.coat_id - b.coat_id);
      // Preserve explicit live choices, then existing path defaults. Unplaced
      // breeds without either get their first implemented coat (numeric order).
      const numericId = b.default_unlock_coat ?? config.breeds[id]?.defaultCoatId ?? candidates.find(c => c.image_exists)?.coat_id ?? candidates[0]?.coat_id;
      const selected = resolveDefaultCoat(id, { default_unlock_coat: numericId }, coats);
      const after = { default_unlock_coat: numericId, default_unlock_coat_name: selected.color_name };
      return { documentId: d.id, breedId: id, before: Object.fromEntries(Object.keys(after).filter(k => Object.hasOwn(b, k)).map(k => [k, b[k]])), after,
        source: b.default_unlock_coat != null ? 'firestore' : config.breeds[id] ? 'bundled' : 'first-available',
        changed: Object.entries(after).some(([k, v]) => b[k] !== v) };
    });
    const apply = process.argv.includes('--apply');
    fs.writeFileSync(path.join(root, 'reports/default-coats-plan.json'), JSON.stringify({ project: credentials.project_id, changes }, null, 2) + '\n');
    if (apply) {
      fs.writeFileSync(path.join(root, `reports/default-coats-backup-${Date.now()}.json`), JSON.stringify(changes, null, 2), { flag: 'wx' });
      await db.runTransaction(async tx => {
        const [currentBreeds, currentCoats] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('coats'))]);
        for (const [before, current] of [[breeds, currentBreeds], [coatsSnapshot, currentCoats]]) {
          assert.equal(before.size, current.size, 'Concurrent catalog change');
          const versions = new Map(before.docs.map(d => [d.id, d.updateTime]));
          current.docs.forEach(d => assert(versions.get(d.id)?.isEqual(d.updateTime), `Concurrent catalog change: ${d.id}`));
        }
        changes.filter(c => c.changed).forEach(c => tx.update(db.doc(`breeds/${c.documentId}`), c.after));
      });
      const verified = await db.collection('breeds').get();
      const byId = new Map(verified.docs.map(d => [d.id, d.data()]));
      changes.forEach(c => Object.entries(c.after).forEach(([k, v]) => assert.equal(byId.get(c.documentId)[k], v)));
      fs.writeFileSync(path.join(root, 'reports/default-coats-applied.json'), JSON.stringify({ verified: true, changes }, null, 2) + '\n');
    }
    console.log(JSON.stringify({ applied: apply, breeds: changes.length, changed: changes.filter(c => c.changed).length, newChoices: changes.filter(c => c.source === 'first-available'), existingLiveChoices: changes.filter(c => c.source === 'firestore').map(c => ({ breed: c.breedId, ...c.after })) }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
