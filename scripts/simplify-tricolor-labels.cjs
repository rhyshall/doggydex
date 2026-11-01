// Read-only by default; --write changes display labels only.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS
  || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
admin.initializeApp({ credential: admin.credential.cert(credentials) });
const db = admin.firestore();
const labels = new Set(['Tricolor (Black, Rust & White)']);
const restoredLabels = {
  beagle__black_red_white: 'Black, Red & White',
  beagle__black_tan_white: 'Black, Tan & White',
  basset_hound__black_red_white: 'Black, Red & White',
  basset_hound__black_tan_white: 'Black, Tan & White',
  bluetick_coonhound__blue_ticked_black_tan: 'Blue Ticked, Black & Tan',
};
const write = process.argv.includes('--write');
function patchFor(data, id) {
  const patch = {};
  if (restoredLabels[id] && data.color_name === 'Tricolor') patch.color_name = restoredLabels[id];
  if (labels.has(data.color_name)) patch.color_name = 'Tricolor';
  if (Array.isArray(data.coatColors) && data.coatColors.some(label => labels.has(label))) {
    patch.coatColors = data.coatColors.map(label => labels.has(label) ? 'Tricolor' : label);
  }
  return patch;
}
async function main() {
  const changes = await db.runTransaction(async tx => {
    const snapshots = await Promise.all(['coats', 'breeds'].map(name => tx.get(db.collection(name))));
    const changes = snapshots.flatMap(snapshot => snapshot.docs).map(doc => ({
      ref: doc.ref, previous: doc.data().color_name || doc.data().coatColors, patch: patchFor(doc.data(), doc.id),
    })).filter(change => Object.keys(change.patch).length);
    if (write) for (const change of changes) tx.update(change.ref, change.patch);
    return changes;
  });
  if (write && changes.length) {
    const saved = await db.getAll(...changes.map(change => change.ref));
    saved.forEach((doc, index) => {
      for (const [key, value] of Object.entries(changes[index].patch)) assert.deepEqual(doc.data()[key], value);
    });
  }
  console.log(JSON.stringify({ project: credentials.project_id, dryRun: !write, verified: write,
    changes: changes.map(({ ref, previous, patch }) => ({ document: ref.path, previous, patch })),
  }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
