const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const sources = [
  'https://www.akc.org/dog-breeds/Skye-Terrier/',
  'https://www.akc.org/expert-advice/dog-breeds/skye-terrier-right-for-you/',
  'https://skyeterrierclubofamerica.org/akc-breed-standard/',
];
// Energy and trainability are editorial app categories based on AKC descriptions.
// Weight is the published typical male range; females can be slightly lighter.
const details = {
  size_category: 'Medium', weight_min_lbs: 35, weight_max_lbs: 45,
  height_min_inches: 9.5, height_max_inches: 10,
  energy_level: 'Low', trainability: 3, origin_country: 'Scotland',
  category_tags: ['Terrier'], temperament: ['Courageous', 'Loyal', 'Intelligent'],
  historical_purpose: 'Developed in Scotland as a working terrier to pursue quarry above and below ground. Its sturdy, low-set body helped it work close to the ground.',
  fun_fact: 'Skye Terriers can have either upright or drop ears. Both ear types are accepted by the breed standard.',
  coat_colors: ['Black', 'Gray', 'Cream', 'Fawn'],
  thumbnail: 'skye_terrier_black.jpg', popularity_rank: null,
};
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  assert(fs.existsSync(path.join(root, 'img', details.thumbnail)));
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore(), apply = process.argv.includes('--apply');
  try {
    const ref = db.doc('breeds/skye_terrier');
    const result = await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      assert(snapshot.exists);
      const before = snapshot.data();
      assert.equal(before.class, 'sleuth');
      assert.equal(before.coat_count, 4);
      const patch = Object.fromEntries(Object.entries(details).filter(([key]) => before[key] == null || before[key] === '' || Array.isArray(before[key]) && !before[key].length));
      if (apply && Object.keys(patch).length) tx.update(ref, { ...patch, updated_at: FieldValue.serverTimestamp() });
      return { before, patch };
    });
    if (apply) {
      const after = (await ref.get()).data();
      for (const [key, value] of Object.entries(result.patch)) assert.deepEqual(after[key], value);
      for (const [key, value] of Object.entries(result.before)) if (key !== 'updated_at' && !(key in result.patch)) assert.deepEqual(after[key], value, `Unexpected change: ${key}`);
      const file = path.join(root, 'data/dog-breeds.json');
      const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
      const breed = catalog.breeds.find(b => b.breed_id === 'skye_terrier');
      Object.assign(breed, {
        size: after.size_category, weightRange: `${after.weight_min_lbs}-${after.weight_max_lbs} lbs`,
        heightRange: `${after.height_min_inches}-${after.height_max_inches} inches`,
        energyLevel: after.energy_level, trainability: after.trainability, originCountry: after.origin_country,
        categoryTags: after.category_tags, temperament: after.temperament, historicalPurpose: after.historical_purpose,
        funFact: after.fun_fact, thumbnail: after.thumbnail, popularityRank: after.popularity_rank,
      });
      fs.writeFileSync(file, JSON.stringify(catalog, null, 2) + '\n');
    }
    const report = { applied: apply, verified: apply, document: ref.path, fields: result.patch, sources,
      editorialRatings: 'Low energy and 3/5 trainability summarize the AKC exercise/training descriptions.',
      weightNote: '35–45 lb is the AKC male range; females may be slightly lighter.' };
    if (apply) fs.writeFileSync(path.join(root, 'reports/skye-terrier-details.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
