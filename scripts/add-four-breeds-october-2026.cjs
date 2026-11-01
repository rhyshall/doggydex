// Dry run: node scripts/add-four-breeds-october-2026.cjs
// Apply:   node scripts/add-four-breeds-october-2026.cjs --apply
// Breed facts: AKC profiles and breed standards; Catahoula: UKC breed standard.
// https://images.akc.org/pdf/breeds/standards/AnatolianShepherdDog.pdf
// https://images.akc.org/pdf/breeds/standards/Azawakh.pdf
// https://images.akc.org/pdf/breeds/standards/Xoloitzcuintli.pdf
// https://www.ukcdogs.com/louisiana-catahoula-leopard-dog
// Energy and trainability are editorial app categories, not measured scores.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const additions = [
  {
    breed_id: 'anatolian_shepherd_dog', breed_name: 'Anatolian Shepherd Dog', class: 'sleuth',
    size_category: 'Large', weight_min_lbs: 80, weight_max_lbs: 150,
    height_min_inches: 27, height_max_inches: 29, energy_level: 'Medium', trainability: 3,
    origin_country: 'Turkey', category_tags: ['Working', 'Livestock Guardian'],
    historical_purpose: 'Developed in Turkey to guard livestock against predators. These independent dogs watched over flocks and made their own decisions while working.',
    fun_fact: 'An Anatolian Shepherd can curl its tail into a wheel when alert. Adult females stand from 27 inches and males from 29 inches, so some dogs are taller than the typical height figures shown here.',
    colors: ['Pinto', 'Brindle', 'Black & White', 'Cream', 'Fawn'],
  },
  {
    breed_id: 'azawakh', breed_name: 'Azawakh', class: 'companion',
    size_category: 'Medium/Large', weight_min_lbs: 33, weight_max_lbs: 55,
    height_min_inches: 23, height_max_inches: 29, energy_level: 'High', trainability: 3,
    origin_country: 'Mali, Niger & Burkina Faso', category_tags: ['Hound', 'Sighthound'],
    historical_purpose: 'A sighthound and companion of nomadic communities in the southern Sahara, traditionally used to pursue game and help guard camps.',
    fun_fact: 'The Azawakh has unusually long legs and a body that is shorter than its height, giving it a distinctive upright silhouette.',
    colors: ['Black & White', 'Red & White', 'Sand', 'Brindle', 'Cream & White'],
  },
  {
    breed_id: 'xoloitzcuintli', breed_name: 'Xoloitzcuintli', class: 'sleuth',
    size_category: 'Small/Medium', weight_min_lbs: 10, weight_max_lbs: 55,
    height_min_inches: 10, height_max_inches: 23, energy_level: 'Medium', trainability: 4,
    origin_country: 'Mexico', category_tags: ['Non-Sporting', 'Companion', 'Watchdog'],
    historical_purpose: 'An ancient Mexican companion and watchdog with a special place in Aztec culture, where it was associated with the god Xolotl.',
    fun_fact: 'Xolos come in toy, miniature, and standard sizes, and each size can be hairless or coated. The height and weight ranges here cover all three sizes.',
    colors: ['Piebald', 'Bronze', 'Brown & White', 'Red', 'Black'],
  },
  {
    breed_id: 'catahoula_leopard_dog', breed_name: 'Catahoula Leopard Dog', class: 'adventurer',
    size_category: 'Medium/Large', weight_min_lbs: 50, weight_max_lbs: 95,
    height_min_inches: 22, height_max_inches: 24, energy_level: 'High', trainability: 3,
    origin_country: 'United States', category_tags: ['Herding', 'Working', 'Hunting'],
    historical_purpose: 'Developed in Louisiana as a versatile working dog for tracking wild game and gathering or holding feral hogs and cattle.',
    fun_fact: 'The Catahoula Leopard Dog became the official state dog of Louisiana in 1979. Despite the name, Catahoulas can have solid coats as well as leopard patterns.',
    colors: ['Chocolate Leopard', 'Blue Leopard Tricolor', 'Red Leopard & White', 'Black Leopard', 'Black'],
  },
];
const key = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const root = path.resolve(__dirname, '..');

function makePlan(breeds, coats) {
  let breedNumber = Math.max(0, ...breeds.map(d => Number(d.data().id) || 0));
  let coatNumber = Math.max(0, ...coats.map(d => Number(d.data().coat_id) || 0));
  const documents = [];
  for (const { colors, ...info } of additions) {
    const duplicate = breeds.find(d => /anatolian/i.test(info.breed_id)
      ? /anatolian/i.test(`${d.id} ${d.data().breed_id} ${d.data().breed_name}`)
      : d.id === info.breed_id || d.data().breed_id === info.breed_id || key(d.data().breed_name || '') === key(info.breed_name));
    assert(!duplicate, `Breed already exists: ${info.breed_id}`);
    assert(!coats.some(d => d.data().breed_id === info.breed_id || d.id.startsWith(`${info.breed_id}__`)), `Coats already exist: ${info.breed_id}`);
    for (const field of ['origin_country', 'size_category', 'energy_level', 'historical_purpose', 'fun_fact']) assert(info[field]);
    assert(info.category_tags.length && info.height_min_inches > 0 && info.height_max_inches >= info.height_min_inches);
    documents.push({ path: `breeds/${info.breed_id}`, data: {
      ...info, id: ++breedNumber, coat_count: colors.length,
      popularity_rank: null, progress_rank: null, thumbnail: `${info.breed_id}_thumb.jpg`,
    } });
    for (const color of colors) {
      const suffix = key(color);
      const name = `${info.breed_id}__${suffix}`;
      const stem = `${info.breed_id}_${suffix}`;
      documents.push({ path: `coats/${name}`, data: {
        coat_id: ++coatNumber, coat_name: name, breed_id: info.breed_id, color_name: color,
        image_exists: false, image_two_exists: false, image_three_exists: false,
        image_four_exists: false, image_five_exists: false,
        img_filename: `${stem}.jpg`, img_two_filename: `${stem}_two.jpg`,
        img_three_filename: `${stem}_three.jpg`, img_four_filename: `${stem}_four.jpg`,
        img_five_filename: `${stem}_five.jpg`,
      } });
    }
  }
  assert.equal(documents.length, 24);
  assert.equal(new Set(documents.map(d => d.path)).size, 24);
  return documents;
}

async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    const apply = process.argv.includes('--apply');
    let expected;
    if (apply) {
      expected = await db.runTransaction(async tx => {
        const [breeds, coats] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('coats'))]);
        const plan = makePlan(breeds.docs, coats.docs);
        plan.forEach(({ path: documentPath, data }) => tx.create(db.doc(documentPath), { ...data, updated_at: FieldValue.serverTimestamp() }));
        return plan;
      });
      const saved = await db.getAll(...expected.map(d => db.doc(d.path)));
      saved.forEach((snap, i) => {
        assert(snap.exists, expected[i].path);
        const { updated_at, ...data } = snap.data();
        assert(updated_at);
        assert.deepEqual(data, expected[i].data, expected[i].path);
      });
      for (const breed of additions) {
        const linked = await db.collection('coats').where('breed_id', '==', breed.breed_id).get();
        assert.equal(linked.size, 5);
      }
    } else {
      const [breeds, coats] = await Promise.all([db.collection('breeds').get(), db.collection('coats').get()]);
      expected = makePlan(breeds.docs, coats.docs);
    }
    const report = { project: credentials.project_id, applied: apply, verified: apply, documents: expected };
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, `reports/four-breeds-october-2026-${apply ? 'applied' : 'plan'}.json`), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ applied: apply, verified: apply, breeds: additions.map(b => ({ id: b.breed_id, class: b.class, coats: b.colors })), documentCount: expected.length }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
