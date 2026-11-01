// Owner-reviewed legacy XP snapshot. Legacy clients could write XP directly, so
// this is an explicitly trusted migration baseline, not historical anti-cheat.
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
async function main() {
  const key = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  if (key.project_id !== 'doggydex-f83a1') throw Error('Unexpected project');
  initializeApp({ credential: cert(key) }); const db = getFirestore();
  try {
    const users = (await db.collection('users').get()).docs.filter(d => d.data().onboarding?.firstDiscoveryVersion !== 3);
    console.log(`${users.length} legacy accounts; ${process.argv.includes('--apply') ? 'applying approved baselines' : 'dry-run, no writes'}`);
    if (!process.argv.includes('--apply')) return;
    const backup = [];
    for (const user of users) {
      const progress = await user.ref.collection('breedProgress').get();
      backup.push({ uid: user.id, profile: user.data(), progress: progress.docs.map(d => ({ id: d.id, data: d.data() })) });
    }
    fs.mkdirSync(path.join(root, 'temp/migration-backups'), { recursive: true });
    fs.writeFileSync(path.join(root, `temp/migration-backups/legacy-trainers-${Date.now()}.json`), JSON.stringify(backup, null, 2), { flag: 'wx' });
    for (const user of users) await db.runTransaction(async tx => {
      const fresh = await tx.get(user.ref), baseline = db.doc(`trainerMigrationBaselines/${user.id}`);
      if (fresh.data().onboarding?.firstDiscoveryVersion === 3) return;
      if ((fresh.data().totalXP || 0) !== (user.data().totalXP || 0)) throw Error('A player earned XP during backup. Rerun to refresh safely.');
      tx.set(baseline, { totalXP: Number(fresh.data().totalXP) || 0, approvedAt: FieldValue.serverTimestamp() });
    });
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
