// Preview by default; --apply fills missing classes without changing existing assignments.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const config = require('../data/trainer-paths-v3.json');
const root = path.resolve(__dirname, '..');
const valid = ['companion', 'sleuth', 'adventurer', 'all'];
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    const snapshot = await db.collection('breeds').get();
    const changes = snapshot.docs.map(d => {
      const b = d.data(), id = b.breed_id || d.id;
      const cls = b.class ?? config.breeds[id]?.class;
      assert(valid.includes(cls), `Missing or invalid class: ${id}`);
      if (b.class && config.breeds[id]?.class) assert.equal(b.class, config.breeds[id].class, `Conflicting class: ${id}`);
      return { documentId: d.id, breedId: id, before: b.class ?? null, after: cls, changed: b.class !== cls };
    });
    const apply = process.argv.includes('--apply');
    const report = { applied: apply, breeds: changes.length, changed: changes.filter(c => c.changed).length, counts: Object.fromEntries(valid.map(cls => [cls, changes.filter(c => c.after === cls).length])), changes };
    fs.writeFileSync(path.join(root, 'reports/breed-classes-plan.json'), JSON.stringify({ ...report, applied: false }, null, 2) + '\n');
    if (apply) {
      fs.writeFileSync(path.join(root, `reports/breed-classes-backup-${Date.now()}.json`), JSON.stringify(changes, null, 2), { flag: 'wx' });
      await db.runTransaction(async tx => {
        const current = await tx.get(db.collection('breeds'));
        assert.equal(current.size, snapshot.size, 'Catalog changed during migration');
        const versions = new Map(snapshot.docs.map(d => [d.id, d.updateTime]));
        current.docs.forEach(d => assert(versions.get(d.id)?.isEqual(d.updateTime), `Concurrent edit: ${d.id}`));
        changes.filter(c => c.changed).forEach(c => tx.update(db.doc(`breeds/${c.documentId}`), { class: c.after }));
      });
      const saved = await db.collection('breeds').get();
      const byId = new Map(saved.docs.map(d => [d.id, d.data()]));
      changes.forEach(c => assert.equal(byId.get(c.documentId).class, c.after));
      fs.writeFileSync(path.join(root, 'reports/breed-classes-applied.json'), JSON.stringify({ ...report, verified: true }, null, 2) + '\n');
    }
    console.log(JSON.stringify({ applied: apply, verified: apply, breeds: report.breeds, changed: report.changed, counts: report.counts }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
