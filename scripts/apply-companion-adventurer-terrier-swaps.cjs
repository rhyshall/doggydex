const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const plan = process.argv.includes('--norwich')
  ? require('../reports/companion-adventurer-norwich-swaps.json')
  : require('../reports/companion-adventurer-terrier-swaps.json');
const pathIds = ['companion', 'adventurer'];
async function main() {
  for (const id of pathIds) {
    const expected = structuredClone(plan.before[id]);
    for (const [a, b] of plan.swaps) {
      const ta = expected.tiers.find(t => t.entries.includes(a)), tb = expected.tiers.find(t => t.entries.includes(b));
      assert(ta && tb);
      const ia = ta.entries.indexOf(a), ib = tb.entries.indexOf(b);
      ta.entries[ia] = b; tb.entries[ib] = a;
    }
    assert.deepEqual(expected, plan.after[id]);
  }
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore(), apply = process.argv.includes('--apply');
  try {
    const result = await db.runTransaction(async tx => {
      const [paths, breeds] = await Promise.all([tx.get(db.collection('trainerPaths')), tx.get(db.collection('breeds'))]);
      const documents = Object.fromEntries(paths.docs.map(d => [d.id, d.data()]));
      const pending = [];
      for (const id of pathIds) {
        const live = { starters: documents[id].starters, tiers: documents[id].tiers };
        if (JSON.stringify(live) !== JSON.stringify(plan.after[id])) {
          assert.deepEqual(live, plan.before[id], `Live ${id} path changed since review`);
          pending.push(id);
        }
        documents[id].tiers = plan.after[id].tiers;
      }
      decodeTrainerPaths(documents, Object.fromEntries(breeds.docs.map(d => [d.id, d.data()])));
      if (apply) for (const id of pending) tx.update(db.doc(`trainerPaths/${id}`), { tiers: plan.after[id].tiers });
      return { applied: apply, writes: apply ? pending.length : 0, playerWrites: 0 };
    });
    if (apply) {
      const saved = await db.getAll(...pathIds.map(id => db.doc(`trainerPaths/${id}`)));
      saved.forEach(doc => assert.deepEqual(doc.data().tiers, plan.after[doc.id].tiers));
      result.verified = true;
      const reportName = process.argv.includes('--norwich') ? 'companion-adventurer-norwich-swaps-applied.json' : 'companion-adventurer-terrier-swaps-applied.json';
      fs.writeFileSync(path.join(__dirname, '../reports', reportName), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify(result));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
