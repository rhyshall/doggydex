const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const plan = require('../reports/american-akita-sleuth-swap.json');
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore(), apply = process.argv.includes('--apply');
  try {
    const result = await db.runTransaction(async tx => {
      const [paths, breeds, coats] = await Promise.all([
        tx.get(db.collection('trainerPaths')), tx.get(db.collection('breeds')),
        tx.get(db.collection('coats').where('breed_id', '==', 'akita_american')),
      ]);
      const documents = Object.fromEntries(paths.docs.map(d => [d.id, d.data()]));
      const catalog = Object.fromEntries(breeds.docs.map(d => [d.id, d.data()]));
      assert(['Akita (American)', 'American Akita'].includes(catalog.akita_american?.breed_name));
      const live = { starters: documents.sleuth.starters, tiers: documents.sleuth.tiers };
      if (JSON.stringify(live) !== JSON.stringify(plan.after)) assert.deepEqual(live, plan.before);
      documents.sleuth.tiers = plan.after.tiers;
      catalog.akita_american.breed_name = 'American Akita';
      decodeTrainerPaths(documents, catalog);
      const updates = [{ ref: db.doc('breeds/akita_american'), data: { breed_name: 'American Akita', ...(catalog.akita_american.breed === 'Akita (American)' ? { breed: 'American Akita' } : {}) } },
        { ref: db.doc('trainerPaths/sleuth'), data: { tiers: plan.after.tiers } }];
      for (const coat of coats.docs) {
        const data = Object.fromEntries(['breed_name', 'breed'].filter(key => coat.data()[key] === 'Akita (American)').map(key => [key, 'American Akita']));
        if (Object.keys(data).length) updates.push({ ref: coat.ref, data });
      }
      if (apply) updates.forEach(update => tx.update(update.ref, update.data));
      return { applied: apply, updates: updates.map(u => ({ path: u.ref.path, data: u.data })), playerWrites: 0 };
    });
    if (apply) {
      const saved = await db.getAll(...result.updates.map(u => db.doc(u.path)));
      saved.forEach((doc, i) => { for (const [key, value] of Object.entries(result.updates[i].data)) assert.deepEqual(doc.data()[key], value); });
      result.verified = true;
      fs.writeFileSync(path.join(__dirname, '../reports/american-akita-sleuth-swap-applied.json'), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify({ applied: apply, verified: result.verified || false, documents: result.updates.map(u => u.path), playerWrites: 0 }));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
