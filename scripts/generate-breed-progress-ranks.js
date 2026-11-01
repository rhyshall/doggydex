/* global __dirname */
// Export the current unlock model from Firestore; never assign or overwrite live ranks.
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
initializeApp({ credential: cert(JSON.parse(fs.readFileSync(credentialPath, 'utf8'))) });
const db = getFirestore();

async function run() {
  const snapshot = await db.collection('breeds').get();
  const allowedLevels = new Set(require('../data/breed-unlock-levels.json'));
  const rows = snapshot.docs.map((doc) => ({ id: doc.id, name: doc.data().breed_name, level: doc.data().progress_rank }));
  if (!rows.length) throw new Error('Live catalog is empty.');
  rows.forEach((row) => {
    if (!row.name || !allowedLevels.has(row.level)) throw new Error('Missing or invalid rank: ' + row.id);
  });
  rows.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const ranks = Object.fromEntries(rows.map((row) => [row.id, row.level]));
  const lines = [
    '# DoggyDex Progress Rank Reference', '',
    'Firestore source of truth: breeds/{breedId}.progress_rank.', '',
    'progress_rank is the trainer level at which a breed becomes eligible for quiz selection.', '',
    'The legacy five-tier model is retired. Do not use or recreate a tier field.', '',
  ];
  const list = ['DoggyDex Breeds by Unlock Level', '================================', ''];
  let total = 0;
  for (const level of [...allowedLevels]) {
    const group = rows.filter((row) => row.level === level);
    total += group.length;
    lines.push('## Level ' + level + ' ? ' + group.length + ' new breeds (' + total + ' total)', '', '| Breed | Breed ID |', '|---|---|');
    list.push('Level ' + level);
    group.forEach((row) => {
      lines.push('| ' + row.name + ' | ' + row.id + ' |');
      list.push(row.name + ' - Level ' + level);
    });
    lines.push('');
    list.push('');
  }
  fs.writeFileSync(path.join(root, 'data/breed-progress-ranks.json'), JSON.stringify(ranks, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'docs/progress-rank-reference.md'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(root, 'docs/breeds-by-unlock-level.txt'), list.join('\n') + '\n');
  console.log('Exported ' + rows.length + ' live breed assignments. Firestore was not modified.');
}
run().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
