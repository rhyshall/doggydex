/* global __dirname */
// Apply the requested tier schedule without changing breed membership or player data.
// Dry run by default. Expected old values make this migration safe to rerun.
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const targetRanks = require('../data/breed-progress-ranks.json');
const targetLevels = require('../data/breed-unlock-levels.json');
const previousLevels = [1, 4, 8, 12, 17, 22, 27, 32, 38, 44, 50];
const previousByTarget = new Map(targetLevels.map((level, index) => [level, previousLevels[index]]));
const root = path.resolve(__dirname, '..');
const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
  || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
initializeApp({ credential: cert(JSON.parse(fs.readFileSync(credentialPath, 'utf8'))) });
const db = getFirestore();

async function run() {
  const snapshot = await db.collection('breeds').get();
  if (snapshot.size !== Object.keys(targetRanks).length) throw new Error('Live and configured catalog sizes differ. Review before migrating.');
  const updates = [];
  const counts = new Map(targetLevels.map((level) => [level, 0]));
  for (const doc of snapshot.docs) {
    const target = targetRanks[doc.id];
    const current = doc.data().progress_rank;
    if (!previousByTarget.has(target)) throw new Error(`Missing target rank: ${doc.id}`);
    if (current !== target && current !== previousByTarget.get(target)) {
      throw new Error(`Unexpected live rank for ${doc.id}: ${current}`);
    }
    counts.set(target, counts.get(target) + 1);
    if (current !== target) updates.push({ doc, current, target });
  }
  console.log(JSON.stringify({ breeds: snapshot.size, updates: updates.length, tiers: [...counts].map(([level, breeds], index) => ({ tier: index + 1, level, breeds })) }, null, 2));
  if (!process.argv.includes('--write')) return;
  if (updates.length > 450) throw new Error('Too many updates for one atomic batch.');
  if (updates.length) {
    fs.mkdirSync(path.join(root, 'temp'), { recursive: true });
    const backup = path.join(root, `temp/breed-unlock-levels-backup-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify(updates.map(({ doc, current, target }) => ({ id: doc.id, previousRank: current, targetRank: target })), null, 2), { flag: 'wx' });
    const batch = db.batch();
    updates.forEach(({ doc, target }) => batch.update(doc.ref, { progress_rank: target }, { lastUpdateTime: doc.updateTime }));
    await batch.commit();
    console.log(`Updated ${updates.length} breed unlock requirements. Backup: ${backup}`);
  }
  const verified = await db.collection('breeds').get();
  if (verified.size !== snapshot.size || verified.docs.some((doc) => doc.data().progress_rank !== targetRanks[doc.id])) {
    throw new Error('Live verification failed.');
  }
  console.log('Verified all live breed unlock requirements.');
}

const timeout = setTimeout(() => { console.error('Firestore operation timed out.'); process.exit(1); }, 30000);
run().catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(async () => { clearTimeout(timeout); await db.terminate(); });
