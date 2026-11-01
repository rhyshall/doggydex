// Preview: node scripts/add-eight-breeds-october-2026.cjs
// Apply and verify: node scripts/add-eight-breeds-october-2026.cjs --apply
// Profile facts: linked kennel-club profiles. Energy, trainability and game classes are editorial.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const write = (p, data) => fs.writeFileSync(path.join(root, p), JSON.stringify(data, null, 2) + '\n');
const definitions = [
  ['australian_kelpie', 'Australian Kelpie', 'adventurer', 'Medium', 25, 46, 17, 20, 'High', 5, 'Australia', ['Herding'], ['Alert', 'Intelligent', 'Energetic'],
    'Developed in Australia to gather and move sheep across large properties, often working independently in demanding conditions.',
    'Working Kelpies can run across the backs of tightly packed sheep to reach the other side of a flock.',
    ['Black', 'Black & Tan', 'Blue & Tan', 'Chocolate', 'Chocolate & Tan', 'Fawn & Tan', 'Red & Tan']],
  ['boykin_spaniel', 'Boykin Spaniel', 'companion', 'Medium', 25, 40, 14, 18, 'High', 4, 'United States', ['Sporting', 'Flushing', 'Retrieving'], ['Friendly', 'Eager', 'Trainable'],
    'Developed in South Carolina to flush wild turkeys and retrieve waterfowl, with a compact build suited to travel in small hunting boats.',
    'The Boykin Spaniel is the official state dog of South Carolina.', ['Liver', 'Dark Chocolate']],
  ['english_pointer', 'English Pointer', 'sleuth', 'Large', 45, 75, 23, 28, 'High', 4, 'England', ['Sporting', 'Pointing'], ['Alert', 'Athletic', 'Even-tempered'],
    'Developed as a bird dog that searches open ground for game and holds a still pointing stance to show hunters where birds are hiding.',
    'The breed takes its name from its pointing pose: a motionless stance with the nose directed toward hidden game birds.',
    ['Black & White Ticked', 'Black', 'Lemon & White', 'Liver & White Ticked', 'Orange & White Ticked']],
  ['gordon_setter', 'Gordon Setter', 'sleuth', 'Large', 45, 80, 23, 27, 'High', 4, 'Scotland', ['Sporting', 'Setting'], ['Confident', 'Affectionate', 'Resolute'],
    'Developed in Scotland to locate game birds by scent and indicate their position, with the stamina to work over rough ground.',
    'The Gordon Setter is named after the Duke of Gordon, whose Scottish kennels helped establish the breed.', ['Black & Tan']],
  ['leonberger', 'Leonberger', 'companion', 'Large', 90, 170, 25.5, 31.5, 'Medium', 4, 'Germany', ['Working', 'Companion', 'Draft'], ['Gentle', 'Friendly', 'Calm'],
    'Developed in the German town of Leonberg as an imposing companion; the breed also worked on farms, pulling carts and helping with general farm duties.',
    'According to breed tradition, the Leonberger was developed to resemble the lion on the town of Leonberg\'s coat of arms.',
    ['Lion Gold', 'Red', 'Reddish Brown', 'Sandy']],
  ['miniature_pinscher', 'Miniature Pinscher', 'adventurer', 'Small', 8, 10, 10, 12.5, 'High', 3, 'Germany', ['Toy', 'Ratting', 'Companion'], ['Fearless', 'Spirited', 'Alert'],
    'Developed in Germany as a small farmyard ratter, hunting mice and rats around homes and stables before becoming a companion dog.',
    'The Miniature Pinscher is known for a high-stepping hackney gait, with the front legs lifting sharply as it trots.',
    ['Red', 'Black & Rust', 'Chocolate & Rust', 'Stag Red']],
  ['schipperke', 'Schipperke', 'sleuth', 'Small', 10, 16, 10, 13, 'High', 3, 'Belgium', ['Non-Sporting', 'Watchdog', 'Ratting'], ['Curious', 'Alert', 'Confident'],
    'Developed in Belgium as a watchdog and vermin hunter, guarding workshops and canal barges while keeping rats under control.',
    'A thick ruff around the neck and shoulders gives the Schipperke its distinctive silhouette.', ['Black', 'Chocolate', 'Cream']],
  ['swedish_vallhund', 'Swedish Vallhund', 'adventurer', 'Small', 20, 35, 11.5, 13.5, 'High', 4, 'Sweden', ['Herding', 'Farm Dog'], ['Alert', 'Friendly', 'Energetic'],
    'Kept on Swedish farms for centuries to herd cattle, watch over the farm and help control vermin.',
    'Swedish Vallhunds can be born with naturally short tails or long tails; both are part of the breed.', ['Wolf Sable', 'Red Sable']],
];
const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function plan(breeds, coats) {
  let bid = Math.max(...breeds.map(b => Number(b.id) || 0));
  let cid = Math.max(...coats.map(c => Number(c.coat_id) || 0));
  return definitions.map(([breed_id, breed_name, cls, size_category, weight_min_lbs, weight_max_lbs, height_min_inches, height_max_inches, energy_level, trainability, origin_country, category_tags, temperament, historical_purpose, fun_fact, colors]) => {
    assert(!breeds.some(b => b.breed_id === breed_id || b.docId === breed_id || b.breed_name === breed_name), `Existing breed: ${breed_id}`);
    assert(!coats.some(c => c.breed_id === breed_id || c.docId.startsWith(`${breed_id}__`)));
    const additions = colors.map(color_name => {
      const stem = `${breed_id}_${key(color_name)}`;
      const c = { coat_id: ++cid, coat_name: `${breed_id}__${key(color_name)}`, breed_id, color_name };
      for (const variant of ['', '_two', '_three', '_four', '_five']) {
        c[`img${variant}_filename`] = `${stem}${variant}.jpg`;
        c[`image${variant}_exists`] = fs.existsSync(path.join(root, 'img', `${stem}${variant}.jpg`));
      }
      assert(c.image_exists, `Missing primary image: ${stem}`);
      return c;
    });
    const files = fs.readdirSync(path.join(root, 'img')).filter(f => f.startsWith(`${breed_id}_`) && /\.jpg$/i.test(f));
    const enabled = additions.flatMap(c => ['', '_two', '_three', '_four', '_five'].filter(v => c[`image${v}_exists`]).map(v => c[`img${v}_filename`]));
    assert.deepEqual(files.sort(), enabled.sort(), `Unmapped image for ${breed_id}`);
    const breed = { breed_id, breed_name, id: ++bid, class: cls, size_category, weight_min_lbs, weight_max_lbs,
      height_min_inches, height_max_inches, energy_level, trainability, origin_country, category_tags, temperament,
      historical_purpose, fun_fact, coat_count: additions.length, coat_colors: colors,
      popularity_rank: null, progress_rank: null, thumbnail: additions[0].img_filename,
      default_unlock_coat: additions[0].coat_id, default_unlock_coat_name: additions[0].color_name,
      trainer_path_version: 3, trainer_path_excluded: true };
    return { breed, coats: additions, source: `https://www.akc.org/dog-breeds/${breed_id === 'english_pointer' ? 'pointer' : breed_id.replaceAll('_', '-')}/` };
  });
}
async function main() {
  const apply = process.argv.includes('--apply');
  const credentials = read('temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    const before = read('temp/eight-breeds-before.json');
    const additions = plan(before.breeds, before.coats);
    assert.equal(additions.length, 8); assert.equal(additions.flatMap(a => a.coats).length, 28);
    const report = { project: credentials.project_id, applied: false, additions,
      notes: ['Tiers and progress ranks remain unassigned; new breeds are excluded from trainer paths until assigned.',
        'Vallhund-prefixed files duplicate the Swedish Vallhund images byte-for-byte; only canonical filenames are mapped.',
        'Coat labels describe the supplied images, not eligibility under a particular kennel-club show standard.',
        'Energy, trainability and game classes are editorial categories; popularity ranks are intentionally unknown.'] };
    write('reports/eight-breeds-october-2026-plan.json', report);
    if (!apply) { console.log(JSON.stringify({ breeds: additions.map(a => a.breed.breed_name), coats: 28 }, null, 2)); return; }
    const localPaths = ['data/dog-breeds.json', 'data/trainer-path-sources/default-coats.csv', 'data/trainer-paths-v3.json', 'functions/shared/data/trainer-paths-v3.json'];
    const originals = Object.fromEntries(localPaths.map(p => [p, fs.readFileSync(path.join(root, p), 'utf8')]));
    const catalog = JSON.parse(originals['data/dog-breeds.json']);
    additions.forEach(({ breed: b, coats }) => {
      assert(!catalog.breeds.some(old => old.breed_id === b.breed_id));
      catalog.breeds.push({ ...b, breed: b.breed_name, size: b.size_category,
        weightRange: `${b.weight_min_lbs}-${b.weight_max_lbs} lbs`, heightRange: `${b.height_min_inches}-${b.height_max_inches} inches`,
        energyLevel: b.energy_level, originCountry: b.origin_country, categoryTags: b.category_tags,
        historicalPurpose: b.historical_purpose, funFact: b.fun_fact, popularityRank: null, progressRank: null,
        coatCount: coats.length, coatColors: b.coat_colors, coats });
    });
    write(`reports/eight-breeds-backup-${Date.now()}.json`, { files: originals, before });
    await db.runTransaction(async tx => {
      const [bs, cs] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('coats'))]);
      const current = plan(bs.docs.map(d => ({ docId: d.id, ...d.data() })), cs.docs.map(d => ({ docId: d.id, ...d.data() })));
      assert.deepEqual(current, additions, 'Catalog IDs changed; regenerate the preview');
      additions.forEach(({ breed, coats }) => {
        tx.create(db.doc(`breeds/${breed.breed_id}`), { ...breed, updated_at: FieldValue.serverTimestamp() });
        coats.forEach(c => tx.create(db.doc(`coats/${c.coat_name}`), { ...c, updated_at: FieldValue.serverTimestamp() }));
      });
    });
    const expected = additions.flatMap(({ breed, coats }) => [ [`breeds/${breed.breed_id}`, breed], ...coats.map(c => [`coats/${c.coat_name}`, c]) ]);
    const saved = await db.getAll(...expected.map(([p]) => db.doc(p)));
    saved.forEach((d, i) => { assert(d.exists); const { updated_at, ...data } = d.data(); assert(updated_at); assert.deepEqual(data, expected[i][1]); });
    write('data/dog-breeds.json', catalog);
    const csvPath = 'data/trainer-path-sources/default-coats.csv';
    fs.writeFileSync(path.join(root, csvPath), originals[csvPath].trimEnd() + '\n' + additions.map(({ breed: b }) => `${b.breed_name},${b.class},${b.default_unlock_coat_name},${b.default_unlock_coat},False,False`).join('\n') + '\n');
    const config = require('./build-trainer-paths.cjs').build(catalog.breeds);
    const oldConfig = JSON.parse(originals['data/trainer-paths-v3.json']);
    assert.deepEqual(config.paths, oldConfig.paths); assert.deepEqual(config.legendaryTier, oldConfig.legendaryTier);
    additions.forEach(({ breed: b }) => assert(config.unplaced.includes(b.breed_id)));
    write('data/trainer-paths-v3.json', config);
    write('functions/shared/data/trainer-paths-v3.json', config);
    write('reports/eight-breeds-october-2026-applied.json', { ...report, applied: true, verified: true });
    console.log(JSON.stringify({ applied: true, verified: true, breeds: 8, coats: 28, enabledImages: 28, tiersAssigned: 0 }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
