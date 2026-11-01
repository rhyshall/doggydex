// Preview: node scripts/add-griffon-nivernais.js
// Create and verify: node scripts/add-griffon-nivernais.js --write
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const assert = require('node:assert/strict');
const path = require('node:path');

const serviceAccount = require(path.resolve(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'));
assert.equal(serviceAccount.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();
const write = process.argv.includes('--write');
const breedId = 'griffon_nivernais';
const colors = [
  ['wolf_gray', 'Wolf Gray'],
  ['fawn', 'Fawn'],
  ['black_tan', 'Black & Tan'],
];

async function main() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatRefs = colors.map(([suffix]) => db.collection('coats').doc(`${breedId}__${suffix}`));
  const expected = await db.runTransaction(async transaction => {
    const [breeds, coats] = await Promise.all([
      transaction.get(db.collection('breeds')),
      transaction.get(db.collection('coats')),
    ]);
    assert(!breeds.docs.some(item => item.id === breedId || /griffon[ _-]*nivernais/i.test(item.data().breed_name || '')), 'Griffon Nivernais already exists; no documents were changed.');
    assert(!coats.docs.some(item => item.id.startsWith(`${breedId}__`) || item.data().breed_id === breedId), 'Griffon Nivernais coats already exist; no documents were changed.');
    const nextCoatId = coats.docs.reduce((max, item) => Number.isInteger(item.data().coat_id) ? Math.max(max, item.data().coat_id) : max, 0) + 1;
    const popularity = breeds.docs.reduce((max, item) => Number.isFinite(item.data().popularity_rank) ? Math.max(max, item.data().popularity_rank) : max, 0) + 1;
    // Origin, height, working purpose and coat: FCI standard 17.
    // https://www.fci.be/Nomenclature/Standards/017g06-en.pdf
    // Weight: https://ckcusa.com/breeds/griffon-nivernais/
    // Trainability and energy are app editorial ratings inferred from the
    // independent, persistent working-hound temperament; not official scores.
    const breed = {
      breed_id: breedId,
      breed_name: 'Griffon Nivernais',
      size_category: 'Medium',
      weight_min_lbs: 49,
      weight_max_lbs: 55,
      height_min_inches: 20.9,
      height_max_inches: 24.4,
      energy_level: 'High',
      trainability: 3,
      fun_fact: 'Its shaggy coat forms pronounced eyebrows and a small beard, giving this French hound a rustic appearance.',
      historical_purpose: 'Tracked and hunted wild boar in France, working in packs or individually through difficult terrain and dense undergrowth.',
      origin_country: 'France',
      popularity_rank: popularity, // App sorting fallback, not a kennel-club rank.
      progress_rank: 80, // Tier 15, assigned after the initial catalog addition.
      coat_count: colors.length,
      category_tags: ['Hound', 'Scenthound', 'Hunting'],
      thumbnail: `${breedId}_thumb.jpg`,
    };
    const coatData = colors.map(([suffix, name], index) => {
      const stem = `${breedId}_${suffix}`;
      return {
        coat_id: nextCoatId + index,
        coat_name: coatRefs[index].id,
        breed_id: breedId,
        color_name: name,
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
    const data = [breed, ...coatData];
    if (write) [breedRef, ...coatRefs].forEach((ref, index) => transaction.create(ref, { ...data[index], updated_at: FieldValue.serverTimestamp() }));
    return data;
  });
  if (!write) {
    console.log(JSON.stringify({ dryRun: true, project: 'doggydex-f83a1', documents: expected }, null, 2));
    return;
  }
  const actual = await db.getAll(breedRef, ...coatRefs);
  actual.forEach((snapshot, index) => {
    assert(snapshot.exists, `Missing ${snapshot.id}`);
    const { updated_at, ...data } = snapshot.data();
    assert(updated_at, `Missing timestamp: ${snapshot.id}`);
    assert.deepEqual(data, expected[index]);
  });
  assert.equal((await db.collection('coats').where('breed_id', '==', breedId).get()).size, 3);
  console.log(JSON.stringify({ verified: true, breed: breedId, progress_rank: actual[0].data().progress_rank,
    coats: actual.slice(1).map(item => ({ id: item.id, coat_id: item.data().coat_id, color: item.data().color_name })) }, null, 2));
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; }).finally(() => db.terminate());
