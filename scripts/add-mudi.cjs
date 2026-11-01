// Preview: node scripts/add-mudi.cjs; apply: node scripts/add-mudi.cjs --apply
// Breed facts: https://www.akc.org/dog-breeds/mudi/
// Energy and trainability are editorial app categories.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const write = (p, value) => fs.writeFileSync(path.join(root, p), JSON.stringify(value, null, 2) + '\n');
const colors = ['Blue Merle', 'Brown Merle', 'White', 'Black', 'Fawn'];
async function main() {
  const credentials = read(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    const [bs, cs] = await Promise.all([db.collection('breeds').get(), db.collection('coats').get()]);
    assert(!bs.docs.some(d => d.id === 'mudi' || d.data().breed_id === 'mudi'));
    assert(!cs.docs.some(d => d.id.startsWith('mudi__') || d.data().breed_id === 'mudi'));
    const old = bs.docs.find(d => d.id === 'dandie_dinmont_terrier');
    assert(old);
    const next = Math.max(...cs.docs.map(d => Number(d.data().coat_id) || 0)) + 1;
    const breed = {
      breed_id: 'mudi', breed_name: 'Mudi', class: 'sleuth',
      id: Math.max(...bs.docs.map(d => Number(d.data().id) || 0)) + 1,
      size_category: 'Medium', weight_min_lbs: 18, weight_max_lbs: 29,
      height_min_inches: 15, height_max_inches: 18.5, energy_level: 'High', trainability: 5,
      origin_country: 'Hungary', category_tags: ['Herding'],
      historical_purpose: 'Developed in Hungary as a versatile farm dog for herding livestock and guarding the farm.',
      fun_fact: 'The Mudi joined the American Kennel Club Herding Group in 2022.',
      coat_count: 5, popularity_rank: null, progress_rank: old.data().progress_rank,
      thumbnail: 'mudi_thumb.jpg', default_unlock_coat: next,
      default_unlock_coat_name: 'Blue Merle', trainer_path_version: 3, trainer_path_excluded: false,
    };
    const coats = colors.map((color, i) => {
      const suffix = color.toLowerCase().replaceAll(' ', '_');
      const c = { coat_id: next + i, coat_name: `mudi__${suffix}`, breed_id: 'mudi', color_name: color };
      for (const variant of ['', '_two', '_three', '_four', '_five']) {
        c[`image${variant}_exists`] = false;
        c[`img${variant}_filename`] = `mudi_${suffix}${variant}.jpg`;
      }
      return c;
    });
    const catalog = read('data/dog-breeds.json');
    assert(!catalog.breeds.some(b => b.breed_id === 'mudi'));
    catalog.breeds.push({ ...breed, breed: 'Mudi', size: 'Medium', weightRange: '18-29 lbs', heightRange: '15-18.5 inches',
      energyLevel: 'High', originCountry: 'Hungary', categoryTags: ['Herding'], coatCount: 5,
      coatColors: colors, coats, funFact: breed.fun_fact });
    const sourcePath = 'data/trainer-path-sources/locked-paths.txt';
    const source = fs.readFileSync(path.join(root, sourcePath), 'utf8');
    assert.equal(source.split('Dandie Dinmont Terrier').length - 1, 3);
    const csvPath = 'data/trainer-path-sources/default-coats.csv';
    const defaults = fs.readFileSync(path.join(root, csvPath), 'utf8');
    assert(!defaults.includes('Mudi,'));
    const config = read('data/trainer-paths-v3.json');
    const slots = [];
    for (const [name, p] of Object.entries(config.paths)) {
      for (const t of p.tiers) t.entries = t.entries.map(id => {
        if (id !== 'dandie_dinmont_terrier') return id;
        slots.push({ path: name, tier: t.number }); return 'mudi';
      });
    }
    assert.equal(slots.length, 3);
    config.breeds.mudi = { class: 'sleuth', name: 'Mudi', defaultCoatId: next, defaultCoatName: 'Blue Merle' };
    config.unplaced = [...new Set([...config.unplaced, 'dandie_dinmont_terrier'])].sort();
    const report = { applied: false, breed, coats, slots, source: 'https://www.akc.org/dog-breeds/mudi/' };
    write('reports/mudi-plan.json', report);
    if (!process.argv.includes('--apply')) { console.log(JSON.stringify(report, null, 2)); return; }
    const localPaths = ['data/dog-breeds.json', sourcePath, csvPath, 'data/trainer-paths-v3.json', 'data/breed-progress-ranks.json', 'data/opening-breed-tiers.json', ...['trainer-paths-v3', 'breed-progress-ranks', 'opening-breed-tiers'].map(n => `functions/shared/data/${n}.json`)];
    write(`reports/mudi-backup-${Date.now()}.json`, { oldBreed: old.data(), files: Object.fromEntries(localPaths.map(p => [p, fs.readFileSync(path.join(root, p), 'utf8')])) });
    await db.runTransaction(async tx => {
      const [currentBreeds, currentCoats] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('coats'))]);
      assert.equal(currentBreeds.size, bs.size); assert.equal(currentCoats.size, cs.size);
      for (const [before, current] of [[bs, currentBreeds], [cs, currentCoats]]) {
        const versions = new Map(before.docs.map(d => [d.id, d.updateTime]));
        current.docs.forEach(d => assert(versions.get(d.id)?.isEqual(d.updateTime), `Concurrent catalog change: ${d.id}`));
      }
      tx.create(db.doc('breeds/mudi'), { ...breed, updated_at: FieldValue.serverTimestamp() });
      coats.forEach(c => tx.create(db.doc(`coats/${c.coat_name}`), { ...c, updated_at: FieldValue.serverTimestamp() }));
      tx.update(old.ref, { trainer_path_excluded: true });
    });
    const saved = await db.getAll(db.doc('breeds/mudi'), ...coats.map(c => db.doc(`coats/${c.coat_name}`)));
    saved.forEach((d, i) => { const { updated_at, ...value } = d.data(); assert(updated_at); assert.deepEqual(value, i ? coats[i - 1] : breed); });
    assert.equal((await db.collection('coats').where('breed_id', '==', 'mudi').get()).size, 5);
    assert.equal((await old.ref.get()).data().trainer_path_excluded, true);
    write('data/dog-breeds.json', catalog);
    fs.writeFileSync(path.join(root, sourcePath), source.replaceAll('Dandie Dinmont Terrier', 'Mudi'));
    fs.writeFileSync(path.join(root, csvPath), defaults.trimEnd() + `\nMudi,Sleuth,Blue Merle,${next},False,False\n`);
    write('data/trainer-paths-v3.json', config);
    // Legacy catalogs still cover retained breeds; Mudi inherits the replaced slot's rank.
    const ranks = read('data/breed-progress-ranks.json'); ranks.mudi = breed.progress_rank; write('data/breed-progress-ranks.json', ranks);
    const opening = read('data/opening-breed-tiers.json'); opening.breeds.mudi = opening.breeds.dandie_dinmont_terrier; write('data/opening-breed-tiers.json', opening);
    for (const n of ['trainer-paths-v3', 'breed-progress-ranks', 'opening-breed-tiers']) fs.copyFileSync(path.join(root, `data/${n}.json`), path.join(root, `functions/shared/data/${n}.json`));
    const generated = require('./build-trainer-paths.cjs').build(catalog.breeds);
    assert.deepEqual(generated, config);
    write('reports/mudi-applied.json', { ...report, applied: true, verified: true });
    console.log(JSON.stringify({ applied: true, verified: true, breedId: breed.id, coatIds: coats.map(c => c.coat_id), slots }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
