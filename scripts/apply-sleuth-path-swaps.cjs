const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const plan = process.argv.includes('--terrier-swaps')
  ? require('../reports/sleuth-terrier-swaps.json')
  : process.argv.includes('--skye-swaps')
  ? require('../reports/sleuth-skye-swaps.json')
  : process.argv.includes('--finnish-groenendael')
  ? require('../reports/sleuth-finnish-groenendael-swap.json')
  : require('../reports/sleuth-path-swaps.json');
async function main() {
  // Verify the plan is precisely the requested sequential swaps.
  const expected = structuredClone(plan.before);
  for (const [a, b] of plan.swaps) {
    const ta = expected.tiers.find(t => t.entries.includes(a)), tb = expected.tiers.find(t => t.entries.includes(b));
    assert(ta && tb);
    const ia = ta.entries.indexOf(a), ib = tb.entries.indexOf(b);
    ta.entries[ia] = b; tb.entries[ib] = a;
  }
  assert.deepEqual(expected, plan.after);
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore(), apply = process.argv.includes('--apply');
  try {
    const result = await db.runTransaction(async tx => {
      const [paths, breeds] = await Promise.all([tx.get(db.collection('trainerPaths')), tx.get(db.collection('breeds'))]);
      const documents = Object.fromEntries(paths.docs.map(d => [d.id, d.data()]));
      const live = { starters: documents.sleuth.starters, tiers: documents.sleuth.tiers };
      const alreadyApplied = JSON.stringify(live) === JSON.stringify(plan.after);
      if (!alreadyApplied) assert.deepEqual(live, plan.before, 'Live Sleuth path changed since review');
      documents.sleuth = { ...documents.sleuth, tiers: plan.after.tiers };
      decodeTrainerPaths(documents, Object.fromEntries(breeds.docs.map(d => [d.id, d.data()])));
      if (apply && !alreadyApplied) tx.update(db.doc('trainerPaths/sleuth'), { tiers: plan.after.tiers });
      return { applied: apply, writes: apply && !alreadyApplied ? 1 : 0, playerWrites: 0 };
    });
    if (apply) {
      const saved = (await db.doc('trainerPaths/sleuth').get()).data();
      assert.deepEqual(saved.tiers, plan.after.tiers);
      result.verified = true;
      const reportName = process.argv.includes('--terrier-swaps') ? 'sleuth-terrier-swaps-applied.json' : process.argv.includes('--skye-swaps') ? 'sleuth-skye-swaps-applied.json' : process.argv.includes('--finnish-groenendael') ? 'sleuth-finnish-groenendael-swap-applied.json' : 'sleuth-path-swaps-applied.json';
      fs.writeFileSync(path.join(__dirname, '../reports', reportName), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify(result));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
