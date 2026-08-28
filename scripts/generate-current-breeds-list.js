// Generate an alphabetized list of the current Firestore breed documents.
// Usage: node scripts/generate-current-breeds-list.js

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
const outputPath = path.resolve(__dirname, '../docs/current-breeds.txt');

async function generateCurrentBreedsList() {
  const snapshot = await db.collection('breeds').get();
  const breeds = snapshot.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.breed_name || data.breed || doc.id,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));

  const lines = [
    'Current DoggyDex Breeds',
    `Total: ${breeds.length}`,
    '',
    ...breeds.map(({ id, name }, index) => `${index + 1}. ${name} (${id})`),
    '',
  ];

  fs.writeFileSync(outputPath, lines.join('\n'), 'utf8');
  console.log(JSON.stringify({ output_path: outputPath, total: breeds.length, breeds }, null, 2));
}

generateCurrentBreedsList().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
