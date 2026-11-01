// Create the Canadian Eskimo breed and six coats. Usage: node scripts/add-canadian-eskimo.js
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const assert = require('node:assert/strict');
const path = require('node:path');

initializeApp({ credential: cert(require(path.resolve(
  __dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
))) });
const db = getFirestore();
const breedId = 'canadian_eskimo';
const coats = [
  { suffix: 'white', colorName: 'White' },
  { suffix: 'black_white', colorName: 'Black & White' },
  { suffix: 'gray_white', colorName: 'Gray & White' },
  { suffix: 'red_white', colorName: 'Red & White' },
  { suffix: 'sable_white', colorName: 'Sable & White' },
  { suffix: 'black', colorName: 'Black' },
];

async function main() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRefs = coats.map(({ suffix }) => coatsRef.doc(`${breedId}__${suffix}`));
  const expected = await db.runTransaction(async (transaction) => {
    const [allBreeds, allCoats] = await Promise.all([
      transaction.get(db.collection('breeds')),
      transaction.get(coatsRef),
    ]);
    if (allBreeds.docs.some((doc) => /canadian.*(eskimo|inuit)/i.test(`${doc.id} ${doc.data().breed_name}`))) {
      throw new Error('A Canadian Eskimo breed document already exists.');
    }
    if (allCoats.docs.some((doc) => doc.id.startsWith(`${breedId}__`) || doc.data().breed_id === breedId)) {
      throw new Error('Canadian Eskimo coat documents already exist.');
    }
    const maxCoatId = allCoats.docs.reduce((max, doc) => {
      const id = doc.data().coat_id;
      return Number.isInteger(id) ? Math.max(max, id) : max;
    }, 0);
    const maxPopularity = allBreeds.docs.reduce((max, doc) => {
      const rank = doc.data().popularity_rank;
      return Number.isFinite(rank) ? Math.max(max, rank) : max;
    }, 0);
    // Physical characteristics and history: Canadian Kennel Club breed profile and standard.
    // https://www.ckc.ca/en/Choosing-a-Dog/Choosing-a-Breed/Working-Dogs/Canadian-Eskimo-Dog
    const breed = {
      breed_id: breedId,
      breed_name: 'Canadian Eskimo',
      size_category: 'Medium/Large',
      weight_min_lbs: 40,
      weight_max_lbs: 88,
      height_min_inches: 19.5,
      height_max_inches: 27.5,
      energy_level: 'High',
      trainability: 3,
      fun_fact: 'Known as Qimmiq by the Inuit, this Arctic sled dog has a dense undercoat that protects it from extreme cold.',
      historical_purpose: 'Pulling sleds and assisting Inuit hunters in the Canadian Arctic',
      origin_country: 'Canada',
      // App sorting fallback, following backfill-null-popularity-ranks.js; not a kennel-club ranking.
      popularity_rank: maxPopularity + 1,
      progress_rank: 50,
      coat_count: coats.length,
      category_tags: ['Working', 'Spitz', 'Sled Dog'],
      thumbnail: `${breedId}_thumb.jpg`,
    };
    const coatData = coats.map(({ suffix, colorName }, index) => {
      const stem = `${breedId}_${suffix}`;
      return {
        coat_id: maxCoatId + index + 1,
        coat_name: coatRefs[index].id,
        breed_id: breedId,
        color_name: colorName,
        image_exists: false,
        image_two_exists: false,
        image_three_exists: false,
        image_four_exists: false,
        image_five_exists: false,
        img_filename: `${stem}.jpg`,
        img_two_filename: `${stem}_two.jpg`,
        img_three_filename: `${stem}_three.jpg`,
        img_four_filename: `${stem}_four.jpg`,
        img_five_filename: `${stem}_five.jpg`,
      };
    });
    transaction.create(breedRef, { ...breed, updated_at: FieldValue.serverTimestamp() });
    coatData.forEach((data, index) => {
      transaction.create(coatRefs[index], { ...data, updated_at: FieldValue.serverTimestamp() });
    });
    return [breed, ...coatData];
  });
  const actual = await db.getAll(breedRef, ...coatRefs);
  actual.forEach((snapshot, index) => {
    assert.ok(snapshot.exists, `Missing document: ${snapshot.id}`);
    const { updated_at, ...data } = snapshot.data();
    assert.ok(updated_at, `Missing timestamp: ${snapshot.id}`);
    assert.deepEqual(data, expected[index]);
  });
  const linkedCoats = await coatsRef.where('breed_id', '==', breedId).get();
  assert.equal(linkedCoats.size, coats.length);
  console.log(JSON.stringify({ verified: true, breed: actual[0].id,
    coats: actual.slice(1).map((doc) => ({ id: doc.id, coat_id: doc.data().coat_id, color: doc.data().color_name })) }, null, 2));
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
}).finally(() => db.terminate());
