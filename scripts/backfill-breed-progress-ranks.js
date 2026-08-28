/* eslint-disable no-console */
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');

const configuredRanks = require('../data/breed-progress-ranks.json');

initializeApp({ credential: applicationDefault() });

const db = getFirestore();
const shouldWrite = process.argv.includes('--write');

function normalizeRank(value) {
  const rank = Number(value);
  return Number.isInteger(rank) && rank >= 1 ? rank : null;
}

async function main() {
  const snapshot = await db.collection('breeds').get();
  const updates = [];
  const missing = [];
  const rankCounts = {};

  snapshot.docs.forEach((breedDoc) => {
    const data = breedDoc.data() || {};
    const breedId = String(data.breed_id || breedDoc.id).trim();
    const rank = normalizeRank(
      configuredRanks[breedId] ?? data.progress_rank ?? data.tier
    );

    if (rank == null) {
      missing.push(breedId);
      return;
    }

    rankCounts[rank] = (rankCounts[rank] || 0) + 1;
    if (normalizeRank(data.progress_rank) !== rank) {
      updates.push({ ref: breedDoc.ref, breedId, rank });
    }
  });

  console.log(`Breed documents: ${snapshot.size}`);
  console.log(`Rank distribution: ${JSON.stringify(rankCounts)}`);
  console.log(`Documents needing updates: ${updates.length}`);

  if (missing.length) {
    throw new Error(`Missing progress_rank assignments for: ${missing.join(', ')}`);
  }

  if (!shouldWrite) {
    console.log('Dry run only. Re-run with --write to update Firestore.');
    return;
  }

  for (let index = 0; index < updates.length; index += 450) {
    const batch = db.batch();
    updates.slice(index, index + 450).forEach(({ ref, rank }) => {
      batch.set(ref, {
        progress_rank: rank,
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }

  console.log(`Updated ${updates.length} breed documents with progress_rank.`);
}

main().catch((error) => {
  console.error('Failed to backfill breed progress ranks:', error);
  process.exitCode = 1;
});
