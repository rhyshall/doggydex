/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const revisions = require('./content/breed-fact-revisions.json');

// Preview by default. --write applies only the two reviewed fact fields,
// then synchronizes those fields (only) into the offline catalog.
async function main() {
  const root = path.resolve(__dirname, '..');
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const save = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), JSON.stringify(data, null, 2) + '\n');
  };
  const original = new Map(read('temp/breed-facts-before.json').map(b => [b.documentId, b]));
  const credential = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS
    || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credential.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credential) });
  const db = getFirestore();
  const fields = ['historical_purpose', 'fun_fact'];
  try {
    const before = await db.collection('breeds').get();
    assert.equal(before.size, 152);
    assert.deepEqual(before.docs.map(d => d.id).sort(), [...original.keys()].sort());
    for (const [id, revision] of Object.entries(revisions)) {
      assert.ok(original.has(id), `Unknown breed: ${id}`);
      assert.ok(revision.reason && revision.source.startsWith('https://'));
      for (const field of fields) {
        if (revision[field] === undefined) continue;
        assert.ok(typeof revision[field] === 'string' && revision[field].trim() === revision[field]);
        assert.ok(revision[field].endsWith('.') && revision[field].length <= 300);
      }
    }
    const changes = [];
    const report = before.docs.map(doc => {
      const revision = revisions[doc.id];
      const expected = original.get(doc.id);
      const patch = {};
      for (const field of fields) {
        const target = revision?.[field] ?? expected[field];
        assert.ok(doc.get(field) === expected[field] || doc.get(field) === target,
          `Fact changed since review: ${doc.id}.${field}; review again before overwriting`);
        if (doc.get(field) !== target) patch[field] = target;
      }
      if (Object.keys(patch).length) changes.push({ doc, patch });
      return {
        breed_id: doc.id,
        status: revision ? 'revised' : 'retained',
        reason: revision?.reason ?? 'Reviewed pair: purpose and trivia provide distinct information; no material rewrite needed.',
        before: Object.fromEntries(fields.map(field => [field, expected[field]])),
        after: Object.fromEntries(fields.map(field => [field, revision?.[field] ?? expected[field]])),
        sources: revision ? [revision.source, ...(revision.additionalSources || [])] : [],
      };
    }).sort((a, b) => a.breed_id.localeCompare(b.breed_id));
    console.log(`${before.size} pairs reviewed; ${Object.keys(revisions).length} revised breeds; ${changes.length} pending Firestore updates.`);
    if (!process.argv.includes('--write')) return;
    const bundle = read('data/dog-breeds.json');
    const bundleBefore = JSON.parse(JSON.stringify(bundle));
    assert.deepEqual(bundle.breeds.map(b => b.breed_id).sort(), [...original.keys()].sort());
    save(`temp/breed-facts-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, {
      firestore: before.docs.map(doc => ({ id: doc.id, ...Object.fromEntries(fields.map(f => [f, doc.get(f)])) })),
      bundle: bundleBefore,
    });
    if (changes.length) {
      const batch = db.batch();
      for (const { doc, patch } of changes) batch.update(doc.ref, patch, { lastUpdateTime: doc.updateTime });
      await batch.commit();
    }
    const after = await db.collection('breeds').get();
    const previous = new Map(before.docs.map(d => [d.id, d.data()]));
    const saved = new Map(after.docs.map(d => [d.id, d.data()]));
    assert.equal(after.size, before.size);
    for (const entry of report) {
      const current = saved.get(entry.breed_id);
      assert.ok(current);
      for (const field of fields) assert.equal(current[field], entry.after[field]);
      const omitFacts = value => Object.fromEntries(Object.entries(value).filter(([key]) => !fields.includes(key)));
      assert.deepEqual(omitFacts(current), omitFacts(previous.get(entry.breed_id)), `Unrelated fields changed: ${entry.breed_id}`);
    }
    for (const breed of bundle.breeds) {
      breed.historicalPurpose = saved.get(breed.breed_id).historical_purpose;
      breed.funFact = saved.get(breed.breed_id).fun_fact;
    }
    const stripBundleFacts = value => ({ ...value, breeds: value.breeds.map(({ historicalPurpose, funFact, ...rest }) => rest) });
    assert.deepEqual(stripBundleFacts(bundle), stripBundleFacts(bundleBefore));
    save('data/dog-breeds.json', bundle);
    const purposes = read('scripts/content/breed-historical-purposes.json');
    for (const entry of report) purposes[entry.breed_id] = entry.after.historical_purpose;
    save('scripts/content/breed-historical-purposes.json', purposes);
    save('reports/breed-facts-review.json', {
      reviewedAt: new Date().toISOString(),
      scope: 'All live breed purpose/trivia pairs reviewed for redundancy and meaningful editorial improvements. Sources document revisions; retained facts were not all independently re-researched.',
      reviewedBreeds: report.length, revisedBreeds: Object.keys(revisions).length,
      firestoreAndBundleVerified: true, breeds: report,
    });
    console.log('Verified all 152 Firestore/bundled fact pairs. Unrelated Firestore and bundled fields preserved. Review: reports/breed-facts-review.json');
  } finally {
    await db.terminate();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
