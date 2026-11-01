// Preview: node scripts/add-kai-ken-hokkaido.cjs
// Apply: node scripts/add-kai-ken-hokkaido.cjs --apply
// Energy, class and trainability are editorial app categories.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const sources = [
  'https://www.akc.org/dog-breeds/kai-ken/',
  'https://www.ukcdogs.com/breed-standards/kai',
  'https://www.akc.org/dog-breeds/hokkaido/',
  'https://res.ukcdogs.com/pdf/breedstandards/Hokkaido.pdf',
];
const additions = [
  {
    breed_id: 'kai_ken', breed_name: 'Kai Ken', class: 'sleuth',
    size_category: 'Medium', weight_min_lbs: 25, weight_max_lbs: 55,
    height_min_inches: 17.5, height_max_inches: 22,
    energy_level: 'High', trainability: 4, origin_country: 'Japan',
    category_tags: ['Spitz', 'Hunting'], temperament: ['Intelligent', 'Loyal', 'Alert'],
    historical_purpose: 'Developed in the mountainous Kai region of Honshu, Japan, to track and hunt game over steep, wooded terrain.',
    fun_fact: 'The Kai Ken is one of Japan\'s six native dog breeds. Its striped brindle coat helps it blend into wooded terrain.',
    coat_colors: ['Black Brindle', 'Brindle', 'Red Brindle'],
  },
  {
    breed_id: 'hokkaido', breed_name: 'Hokkaido', class: 'adventurer',
    size_category: 'Medium', weight_min_lbs: 44, weight_max_lbs: 66,
    height_min_inches: 18, height_max_inches: 20.5,
    energy_level: 'High', trainability: 3, origin_country: 'Japan',
    category_tags: ['Spitz', 'Hunting'], temperament: ['Loyal', 'Alert', 'Brave'],
    historical_purpose: 'Bred by the Ainu people of northern Japan to hunt bears and other game, working in harsh cold and deep snow.',
    fun_fact: 'Also known as the Ainu-ken, the Hokkaido was designated a Japanese National Monument in 1937.',
    coat_colors: ['Red', 'White', 'Black', 'Black & Tan', 'Sesame', 'Brindle'],
  },
];
const key = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function makePlan(breeds, coats) {
  let breedNumber = Math.max(0, ...breeds.map(d => Number(d.data().id) || 0));
  let coatNumber = Math.max(0, ...coats.map(d => Number(d.data().coat_id) || 0));
  const documents = [];
  for (const info of additions) {
    assert(!breeds.some(d => d.id === info.breed_id || d.data().breed_id === info.breed_id || key(d.data().breed_name || '') === key(info.breed_name)), `Breed already exists: ${info.breed_id}`);
    assert(!coats.some(d => d.data().breed_id === info.breed_id || d.id.startsWith(`${info.breed_id}__`)), `Coats already exist: ${info.breed_id}`);
    const breed = {
      ...info, id: ++breedNumber, breed: info.breed_name, size: info.size_category,
      weight_range: `${info.weight_min_lbs}-${info.weight_max_lbs} lbs`,
      height_range: `${info.height_min_inches}-${info.height_max_inches} inches`,
      coat_count: info.coat_colors.length, default_unlock_coat: coatNumber + 1,
      default_unlock_coat_name: info.coat_colors[0],
      popularity_rank: null, progress_rank: null,
      thumbnail: `${info.breed_id}_thumb.jpg`,
      trainer_path_version: 3, trainer_path_excluded: true,
    };
    // Ensure every field currently present in the collection is accounted for.
    for (const field of new Set(breeds.flatMap(d => Object.keys(d.data())))) {
      assert(field === 'updated_at' || Object.hasOwn(breed, field), `Unhandled breed field: ${field}`);
    }
    assert(breed.weight_min_lbs > 0 && breed.weight_max_lbs >= breed.weight_min_lbs);
    assert(breed.height_min_inches > 0 && breed.height_max_inches >= breed.height_min_inches);
    assert(breed.trainability >= 1 && breed.trainability <= 5);
    documents.push({ path: `breeds/${info.breed_id}`, data: breed });
    for (const color of info.coat_colors) {
      const suffix = key(color);
      const coat = { coat_id: ++coatNumber, coat_name: `${info.breed_id}__${suffix}`, breed_id: info.breed_id, color_name: color };
      for (const variant of ['', '_two', '_three', '_four', '_five']) {
        coat[`image${variant}_exists`] = false;
        coat[`img${variant}_filename`] = `${info.breed_id}_${suffix}${variant}.jpg`;
      }
      documents.push({ path: `coats/${coat.coat_name}`, data: coat });
    }
  }
  assert.equal(documents.length, 11);
  assert.equal(new Set(documents.map(d => d.path)).size, documents.length);
  return documents;
}
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    const apply = process.argv.includes('--apply');
    let documents;
    if (apply) {
      documents = await db.runTransaction(async tx => {
        const [breeds, coats] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('coats'))]);
        const plan = makePlan(breeds.docs, coats.docs);
        plan.forEach(d => tx.create(db.doc(d.path), { ...d.data, updated_at: FieldValue.serverTimestamp() }));
        return plan;
      });
      const saved = await db.getAll(...documents.map(d => db.doc(d.path)));
      saved.forEach((snap, i) => {
        assert(snap.exists);
        const { updated_at, ...data } = snap.data();
        assert(updated_at);
        assert.deepEqual(data, documents[i].data, documents[i].path);
      });
      for (const info of additions) {
        const linked = await db.collection('coats').where('breed_id', '==', info.breed_id).get();
        assert.equal(linked.size, info.coat_colors.length);
        const breed = documents.find(d => d.path === `breeds/${info.breed_id}`).data;
        assert(linked.docs.some(d => d.data().coat_id === breed.default_unlock_coat && d.data().color_name === breed.default_unlock_coat_name));
      }
    } else {
      const [breeds, coats] = await Promise.all([db.collection('breeds').get(), db.collection('coats').get()]);
      documents = makePlan(breeds.docs, coats.docs);
    }
    const report = { project: credentials.project_id, applied: apply, verified: apply, sources,
      notes: ['Ranks are null because no published popularity rank or trainer progression slot is assigned.', 'Thumbnail filenames are reserved; no images have been created. New coats have all image availability flags false.'], documents };
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, `reports/kai-ken-hokkaido-${apply ? 'applied' : 'plan'}.json`), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ applied: apply, verified: apply, breeds: documents.filter(d => d.path.startsWith('breeds/')), documentCount: documents.length }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
