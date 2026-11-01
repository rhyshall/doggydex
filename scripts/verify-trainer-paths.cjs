const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { config, STARTERS, validateConfig } = require('../lib/trainer-path-rules');
const { build } = require('./build-trainer-paths.cjs');
const { resolveDefaultCoat } = require('../lib/default-coats');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const root = path.resolve(__dirname, '..');
async function main() {
  validateConfig(config);
  assert.deepEqual(build(require('../data/dog-breeds.json').breeds), config);
  assert.deepEqual(require('../functions/shared/data/trainer-paths-v3.json'), config);
  for (const name of ['trainer-path-rules', 'trainer-path-config', 'legendary-rules', 'default-coats', 'personalized-progression', 'progression-rules']) {
    assert.equal(fs.readFileSync(path.join(root, `lib/${name}.js`), 'utf8'), fs.readFileSync(path.join(root, `functions/shared/lib/${name}.js`), 'utf8'), `${name} server copy`);
  }
  const ids = Object.keys(config.breeds).sort();
  const legendary = config.legendaryTier.slots.map(s => s.breedId);
  // The final source lists and Skye Terrier placement use eight tier-15 slots.
  const sizes = { companion: [8,6,6,8,7,9,10,12,13,15,13,10,8,8,8,6], sleuth: [8,6,6,8,7,9,9,12,13,15,13,10,9,8,8,6], adventurer: [8,6,6,8,7,9,9,12,13,15,13,10,9,8,8,6] };
  const paths = {};
  for (const [name, p] of Object.entries(config.paths)) {
    assert.deepEqual(p.tiers.map(t => t.size), sizes[name], `${name} tier sizes`);
    const regular = p.tiers.flatMap(t => t.entries.filter(id => id !== 'wildcard'));
    const reachable = [...regular, ...STARTERS, ...legendary];
    assert.equal(new Set(reachable).size, reachable.length, `${name} duplicate breeds`);
    assert.deepEqual(reachable.sort(), ids, `${name} complete breed coverage`);
    paths[name] = { regularBreeds: regular.length, starterWildcardPool: STARTERS.length, legendaryBreeds: legendary.length, totalUniqueBreeds: reachable.length, tierSlots: p.tiers.map(t => t.size), wildcardSlots: p.tiers.filter(t => t.entries.includes('wildcard')).length };
  }
  const report = { checkedAt: new Date().toISOString(), paths, errors: [] };
  if (process.argv.includes('--live')) {
    const { initializeApp, cert } = require('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore');
    initializeApp({ credential: cert(require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json')) });
    const db = getFirestore();
    try {
      const [bs, cs, ps] = await Promise.all([db.collection('breeds').get(), db.collection('coats').get(), db.collection('trainerPaths').get()]);
      const breeds = bs.docs.map(d => ({ ...d.data(), documentId: d.id }));
      const coats = cs.docs.map(d => ({ ...d.data(), documentId: d.id }));
      const liveConfig = decodeTrainerPaths(Object.fromEntries(ps.docs.map(d => [d.id, d.data()])), Object.fromEntries(breeds.map(b => [b.breed_id, b])));
      assert.deepEqual(liveConfig.paths, config.paths, 'Live paths and offline fallback match');
      assert.deepEqual(liveConfig.unlockLevels, config.unlockLevels, 'Live unlock levels');
      assert.deepEqual(liveConfig.legendaryTier, config.legendaryTier, 'Live Legendary settings');
      assert.deepEqual(breeds.map(b => b.breed_id).sort(), ids, 'Live breed coverage');
      for (const b of breeds) {
        assert.equal(b.class, config.breeds[b.breed_id].class, `${b.breed_id} live class`);
        const coat = resolveDefaultCoat(b.breed_id, b, coats);
        assert.equal(coat.coat_id, config.breeds[b.breed_id].defaultCoatId, `${b.breed_id} live default`);
        assert.equal(coat.color_name, config.breeds[b.breed_id].defaultCoatName, `${b.breed_id} default name`);
        assert(coat.image_exists && fs.existsSync(path.join(root, 'img', coat.img_filename)), `${b.breed_id} default image`);
      }
      report.firestore = { breedsChecked: breeds.length, coatsRead: coats.length, pathDocumentsChecked: ps.size, pathsAndFallbackMatch: true, classesAndDefaultsMatch: true };
    } finally { await db.terminate(); }
  }
  fs.writeFileSync(path.join(root, 'reports/trainer-path-verification.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
