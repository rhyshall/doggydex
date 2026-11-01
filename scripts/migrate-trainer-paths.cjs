// Dry run by default. No player records are changed by this catalog migration.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { build, csv } = require('./build-trainer-paths.cjs');
const root = path.resolve(__dirname, '..');
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) }); const db = getFirestore();
  try {
    const [bs, cs] = await Promise.all([db.collection('breeds').get(), db.collection('coats').get()]);
    const breeds = bs.docs.map(d => ({ ...d.data(), documentId: d.id }));
    const coats = cs.docs.map(d => ({ ...d.data(), documentId: d.id }));
    const config = build(breeds);
    const errors = [];
    if (breeds.length !== 136 || coats.length !== 527) errors.push('Expected 136 breeds and 527 coats');
    if (new Set(breeds.map(b => b.breed_id)).size !== breeds.length) errors.push('Duplicate canonical breed IDs');
    if (new Set(coats.map(c => c.coat_id)).size !== coats.length) errors.push('Duplicate numeric coat IDs');
    const [headers, ...rows] = csv(fs.readFileSync(path.join(root, 'reports/firestore-breed-coats.csv'), 'utf8'));
    if (rows.length !== 527 || new Set(rows.map(r => r[0])).size !== 136) errors.push('Supplied coat inventory count mismatch');
    for (const r of rows) {
      const c = coats.find(c => c.coat_id === Number(r[headers.indexOf('Coat ID')]));
      const b = breeds.find(b => b.breed_id === c?.breed_id);
      if (!c || c.color_name !== r[1] || b?.breed_name !== r[0]) errors.push(`Inventory mismatch: ${r.join(' / ')}`);
    }
    const changes = [];
    for (const [id, data] of Object.entries(config.breeds)) {
      const b = breeds.find(b => b.breed_id === id);
      const matches = coats.filter(c => c.coat_id === data.defaultCoatId && c.breed_id === id);
      if (matches.length !== 1 || matches[0].color_name !== data.defaultCoatName) { errors.push(`Invalid default coat: ${id}`); continue; }
      if (!matches[0].image_exists || !fs.existsSync(path.join(root, 'img', matches[0].img_filename))) errors.push(`Default image unavailable: ${id}`);
      const after = { default_unlock_coat: data.defaultCoatId, default_unlock_coat_name: data.defaultCoatName, trainer_path_version: 3, class: data.class, trainer_path_excluded: false };
      const before = Object.fromEntries(Object.keys(after).map(k => [k, b[k] ?? null]));
      changes.push({ documentId: b.documentId, breedId: id, before, after, changed: Object.keys(after).some(k => b[k] !== after[k]) });
    }
    const report = { project: credentials.project_id, mode: process.argv.includes('--apply') ? 'apply' : 'dry-run', breedCount: breeds.length, coatCount: coats.length, unresolved: config.unclassified, unplaced: config.unplaced, errors, ready: !errors.length && !config.unclassified.length, changes };
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, 'reports/trainer-path-migration.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ ...report, changes: changes.filter(c => c.changed).length }, null, 2));
    if (process.argv.includes('--apply')) {
      assert(report.ready, 'Migration blocked: resolve validation errors or missing classes');
      const backup = path.join(root, 'reports', `trainer-path-catalog-backup-${Date.now()}.json`);
      fs.writeFileSync(backup, JSON.stringify({ breeds, coats }, null, 2), { flag: 'wx' });
      // Read/compare each chunk transactionally so restart is safe and concurrent
      // catalog edits abort rather than being overwritten by a stale dry run.
      const changed = changes.filter(c => c.changed);
      for (let i = 0; i < changed.length; i += 100) {
        const chunk = changed.slice(i, i + 100);
        await db.runTransaction(async tx => {
          const current = await Promise.all(chunk.map(c => tx.get(db.collection('breeds').doc(c.documentId))));
          chunk.forEach((c, n) => { for (const k of Object.keys(c.before)) assert.deepEqual(current[n].data()[k] ?? null, c.before[k], `Concurrent edit: ${c.breedId}.${k}`); });
          chunk.forEach(c => tx.update(db.collection('breeds').doc(c.documentId), c.after));
        });
      }
      const verified = await db.collection('breeds').get();
      const byId = new Map(verified.docs.map(d => [d.id, d.data()]));
      changes.forEach(c => Object.entries(c.after).forEach(([key, value]) => assert.deepEqual(byId.get(c.documentId)?.[key], value, `Verification failed: ${c.breedId}.${key}`)));
      fs.writeFileSync(path.join(root, 'reports/trainer-path-migration.json'), JSON.stringify({ ...report, appliedCount: changed.length, verified: true, backup }, null, 2) + '\n');
      console.log(`Applied ${changed.length} catalog updates; backup: ${backup}`);
    }
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
