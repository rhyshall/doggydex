const path = require('path');

const { cert, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();

function getUtcWeekKey(date = new Date()) {
  const monday = new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  ));
  const daysSinceMonday = (monday.getUTCDay() + 6) % 7;
  monday.setUTCDate(monday.getUTCDate() - daysSinceMonday);
  return monday.toISOString().slice(0, 10);
}

async function main() {
  const snapshot = await db.collection('users').get();
  const weekKey = getUtcWeekKey();
  let batch = db.batch();
  let pendingWrites = 0;
  let updatedUsers = 0;

  for (const userDoc of snapshot.docs) {
    const data = userDoc.data();
    const updates = {};

    if (typeof data.weeklyHighScore !== 'number') updates.weeklyHighScore = 0;
    if (typeof data.weeklyScoreWeek !== 'string') updates.weeklyScoreWeek = weekKey;
    if (typeof data.bestStreak !== 'number') updates.bestStreak = 0;

    if (Object.keys(updates).length === 0) continue;

    batch.update(userDoc.ref, updates);
    pendingWrites += 1;
    updatedUsers += 1;

    if (pendingWrites === 450) {
      await batch.commit();
      batch = db.batch();
      pendingWrites = 0;
    }
  }

  if (pendingWrites > 0) await batch.commit();

  console.log(`Checked ${snapshot.size} users; updated ${updatedUsers}.`);
  console.log(`Default weeklyScoreWeek: ${weekKey}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
