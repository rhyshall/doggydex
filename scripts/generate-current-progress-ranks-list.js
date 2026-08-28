// Generate a list of current Firestore breeds ordered by progress_rank.
// Usage: node scripts/generate-current-progress-ranks-list.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const outputPath = path.resolve(__dirname, '../docs/current-breed-progress-ranks.txt');

async function generateProgressRanksList() {
  const snapshot = await db.collection('breeds').get();
  const breeds = snapshot.docs
    .map((doc) => {
      const data = doc.data();
      const rank = Number(data.progress_rank);
      return {
        id: doc.id,
        name: data.breed_name || data.breed || doc.id,
        progress_rank: Number.isFinite(rank) && rank >= 1 ? Math.floor(rank) : null,
      };
    })
    .sort((left, right) => {
      const leftRank = left.progress_rank ?? Number.POSITIVE_INFINITY;
      const rightRank = right.progress_rank ?? Number.POSITIVE_INFINITY;
      return leftRank - rightRank || left.name.localeCompare(right.name);
    });

  const ranks = [...new Set(breeds.map(({ progress_rank: rank }) => rank))];
  const lines = ['Current DoggyDex Breed Progress Ranks', `Total breeds: ${breeds.length}`, ''];

  ranks.forEach((rank) => {
    const group = breeds.filter((breed) => breed.progress_rank === rank);
    lines.push(`Progress rank: ${rank ?? 'MISSING'} (${group.length} breeds)`);
    group.forEach(({ id, name }) => lines.push(`- ${name} (${id})`));
    lines.push('');
  });

  fs.writeFileSync(outputPath, lines.join('\n'), 'utf8');
  console.log(JSON.stringify({
    output_path: outputPath,
    total_breeds: breeds.length,
    missing_rank_count: breeds.filter(({ progress_rank: rank }) => rank == null).length,
    rank_counts: ranks.map((rank) => ({
      progress_rank: rank,
      breed_count: breeds.filter((breed) => breed.progress_rank === rank).length,
    })),
    breeds,
  }, null, 2));
}

generateProgressRanksList().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
