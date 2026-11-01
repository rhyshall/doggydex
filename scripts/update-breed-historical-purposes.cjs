/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const descriptions = require('./content/breed-historical-purposes.json');

// Preview: node scripts/update-breed-historical-purposes.cjs
// Apply:   node scripts/update-breed-historical-purposes.cjs --write
// Updates historical_purpose only; existing documents and all other fields are preserved.
async function main() {
  const root = path.resolve(__dirname, '..');
  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
    || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
  const credential = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
  assert.equal(credential.project_id, 'doggydex-f83a1', 'Expected the DoggyDex project');
  initializeApp({ credential: cert(credential) });
  const db = getFirestore();
  const snapshot = await db.collection('breeds').get();
  assert.deepEqual(snapshot.docs.map(doc => doc.id).sort(), Object.keys(descriptions).sort(), 'Content must cover exactly the live breed catalog');
  for (const [id, text] of Object.entries(descriptions)) {
    assert.ok(typeof text === 'string' && text.trim() === text && text.endsWith('.'), `Invalid description: ${id}`);
    assert.ok(text.split(/\s+/).length >= 15 && text.split(/\s+/).length <= 40, `Keep description concise: ${id}`);
  }
  const changes = snapshot.docs.filter(doc => doc.get('historical_purpose') !== descriptions[doc.id]);
  const preview = changes.map(doc => ({
    id: doc.id, name: doc.get('breed_name') || doc.get('breed'),
    before: doc.get('historical_purpose') ?? null, after: descriptions[doc.id],
  }));
  console.log(`${snapshot.size} breeds checked; ${changes.length} historical-purpose descriptions to update.`);
  if (!process.argv.includes('--write')) {
    console.log(JSON.stringify(preview, null, 2));
    return;
  }
  if (!changes.length) return;
  const backupPath = path.join(root, 'temp', `historical-purpose-update-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(backupPath, JSON.stringify(preview, null, 2) + '\n', { flag: 'wx' });
  const batch = db.batch();
  for (const doc of changes) {
    batch.update(doc.ref, { historical_purpose: descriptions[doc.id] }, { lastUpdateTime: doc.updateTime });
  }
  await batch.commit();
  const after = await db.collection('breeds').get();
  assert.equal(after.size, snapshot.size);
  const originals = new Map(snapshot.docs.map(doc => [doc.id, doc.data()]));
  for (const doc of after.docs) {
    assert.equal(doc.get('historical_purpose'), descriptions[doc.id], `Saved content mismatch: ${doc.id}`);
    const previousFields = { ...originals.get(doc.id) };
    const nextFields = { ...doc.data() };
    delete previousFields.historical_purpose;
    delete nextFields.historical_purpose;
    assert.deepEqual(nextFields, previousFields, `Unrelated fields changed: ${doc.id}`);
  }
  console.log(`Verified all ${after.size} descriptions in Firestore; all other breed fields unchanged.`);
  console.log(`Before/after backup: ${path.relative(root, backupPath)}`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
