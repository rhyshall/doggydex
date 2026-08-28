// Normalize tri_color/Tri-color references in Firestore coat documents to tricolor.
// Usage: node scripts/rename-tri-color-references.js [--apply]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const apply = process.argv.includes('--apply');

function normalizeString(value) {
  return value
    .replace(/tri_color/gi, 'tricolor')
    .replace(/tri-color/gi, 'Tricolor');
}

function normalizeData(data) {
  const updates = {};

  for (const [field, value] of Object.entries(data)) {
    if (typeof value !== 'string') continue;
    const normalized = normalizeString(value);
    if (normalized !== value) updates[field] = normalized;
  }

  return updates;
}

async function main() {
  const coatsRef = db.collection('coats');
  const snapshot = await coatsRef.get();
  const changes = snapshot.docs
    .map((document) => {
      const newId = normalizeString(document.id);
      const updates = normalizeData(document.data());
      if (newId === document.id && Object.keys(updates).length === 0) return null;
      return { document, oldId: document.id, newId, updates };
    })
    .filter(Boolean);

  console.log(`Found ${changes.length} coat document(s) requiring normalization.`);
  for (const change of changes) {
    console.log(JSON.stringify({
      oldId: change.oldId,
      newId: change.newId,
      updates: change.updates,
    }, null, 2));
  }

  if (!apply || changes.length === 0) {
    console.log(apply ? 'Nothing to update.' : 'Dry run only. Re-run with --apply to update Firestore.');
    return;
  }

  await db.runTransaction(async (transaction) => {
    const renamedChanges = changes.filter(({ oldId, newId }) => oldId !== newId);
    const destinationRefs = renamedChanges.map(({ newId }) => coatsRef.doc(newId));
    const destinationSnapshots = destinationRefs.length
      ? await transaction.getAll(...destinationRefs)
      : [];

    destinationSnapshots.forEach((destinationSnapshot, index) => {
      if (destinationSnapshot.exists) {
        throw new Error(`Destination document '${renamedChanges[index].newId}' already exists.`);
      }
    });

    for (const { document, oldId, newId, updates } of changes) {
      const normalizedData = {
        ...document.data(),
        ...updates,
        updated_at: FieldValue.serverTimestamp(),
      };

      if (oldId === newId) {
        transaction.update(document.ref, { ...updates, updated_at: FieldValue.serverTimestamp() });
      } else {
        transaction.set(coatsRef.doc(newId), normalizedData);
        transaction.delete(document.ref);
      }
    }
  });

  const verificationSnapshot = await coatsRef.get();
  const remaining = verificationSnapshot.docs.filter((document) => {
    if (/tri[_-]color/i.test(document.id)) return true;
    return Object.values(document.data()).some(
      (value) => typeof value === 'string' && /tri[_-]color/i.test(value),
    );
  });

  console.log(`Updated ${changes.length} coat document(s).`);
  console.log(`Remaining tri_color/Tri-color references: ${remaining.length}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
