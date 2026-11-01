const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function csv(text) {
  return text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line => {
    const fields = []; let value = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') { if (quoted && line[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
      else if (line[i] === ',' && !quoted) { fields.push(value); value = ''; }
      else value += line[i];
    }
    fields.push(value); return fields;
  });
}
function build(breeds) {
  const source = fs.readFileSync(path.join(root, 'data/trainer-path-sources/final-paths.txt'), 'utf8');
  const byName = new Map(breeds.map(b => [b.breed_name || b.breed, b.breed_id]));
  assert.equal(byName.size, breeds.length, 'Duplicate breed names');
  const idFor = name => { const id = byName.get(name); assert(id, `Missing canonical breed: ${name}`); return id; };
  const config = { version: 3, progressionRevision: 2, unlockLevels: [1,3,5,7,10,13,17,22,27,33,40,47,54,62,70,80], paths: {}, breeds: {} };
  let current, tier;
  function classify(id, cls) {
    assert(!config.breeds[id]?.class || config.breeds[id].class === cls, `Conflicting class: ${id}`);
    config.breeds[id] = { ...config.breeds[id], class: cls };
  }
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === 'Shared Legendary Tier') break;
    const heading = line.match(/^(Companion|Sleuth|Adventurer) Path$/);
    if (heading) { current = heading[1].toLowerCase(); config.paths[current] = { starters: [], tiers: [] }; continue; }
    if (line.startsWith('Protected starters:')) {
      config.paths[current].starters = line.slice(19).trim().split(', ').map(idFor);
      config.paths[current].starters.forEach(id => classify(id, current)); continue;
    }
    const matchTier = line.match(/^Tier (\d+) \u2014 Level (?:\d+|TBD) \u2014\s*(\d+) slots/);
    if (matchTier) { tier = { number: Number(matchTier[1]), size: Number(matchTier[2]), entries: [] }; config.paths[current].tiers.push(tier); continue; }
    const entry = line.match(/^\d+\. (.+)$/);
    if (!entry) continue;
    if (entry[1] === 'Wildcard') tier.entries.push('wildcard');
    else if (entry[1] === 'Vacant') tier.entries.push('vacant');
    else {
      const entryParts = entry[1].match(/^(.+?)\s+\[(Companion|Sleuth|Adventurer)\]$/);
      assert(entryParts, 'Missing class: ' + line);
      const id = idFor(entryParts[1].trim());
      classify(id, entryParts[2].toLowerCase()); tier.entries.push(id);
    }
  }
  const [headers, ...rows] = csv(fs.readFileSync(path.join(root, 'data/trainer-path-sources/default-coats.csv'), 'utf8'));
  const seen = new Set();
  for (const row of rows) {
    const data = Object.fromEntries(headers.map((h, i) => [h, row[i]]));
    const id = idFor(data.breed); assert(!seen.has(id), `Duplicate CSV breed: ${id}`); seen.add(id);
    assert.equal(data.is_protected_starter.toLowerCase() === 'true', Object.values(config.paths).some(p => p.starters.includes(id)), `CSV starter mismatch: ${id}`);
    const cls = data.breed_class.toLowerCase();
    // Catalog breeds may be retained without occupying a fixed tier slot.
    if (!config.breeds[id]?.class && ['companion', 'sleuth', 'adventurer', 'all'].includes(cls)) classify(id, cls);
    assert(cls === 'review' || cls === config.breeds[id]?.class, `CSV class differs: ${id}`);
    const numeric = Number(data.default_unlock_coat_id); assert(Number.isInteger(numeric) && numeric > 0);
    config.breeds[id] = { ...config.breeds[id], name: data.breed, defaultCoatId: numeric, defaultCoatName: data.default_unlock_coat };
  }
  config.legendaryTier = JSON.parse(fs.readFileSync(path.join(root, 'data/trainer-path-sources/legendary-tier.json'), 'utf8'));
  const legendaryEntries = source.split('Shared Legendary Tier')[1].split(/\r?\n/)
    .map(line => line.trim().match(/^\d+\. (.+?) \[(Companion|Sleuth|Adventurer|All)\]/)).filter(Boolean);
  assert.deepEqual(config.legendaryTier.slots.map(slot => [slot.breedId, slot.class]),
    legendaryEntries.map(entry => [idFor(entry[1]), entry[2].toLowerCase()]), 'Shared Legendary source order and classes');
  assert(config.legendaryTier.size >= 3);
  assert.equal(config.legendaryTier.slots.length, config.legendaryTier.size);
  assert(['companion', 'sleuth', 'adventurer'].every(cls => config.legendaryTier.slots.filter(s => s.class === cls).length === 1));
  config.legendaryTier.slots.forEach(slot => assert.equal(config.breeds[slot.breedId]?.class, slot.class));
  config.unclassified = Object.keys(config.breeds).filter(id => !config.breeds[id].class).sort();
  const placed = new Set(Object.values(config.paths).flatMap(p => [...p.starters, ...p.tiers.flatMap(t => t.entries)]));
  config.legendaryTier.slots.forEach(slot => { assert(!placed.has(slot.breedId)); placed.add(slot.breedId); });
  config.unplaced = Object.keys(config.breeds).filter(id => !placed.has(id)).sort();
  for (const id of config.unplaced) {
    assert(breeds.find(b => b.breed_id === id)?.tier_unassigned === true, `Undeclared unassigned breed: ${id}`);
    config.breeds[id].tier_unassigned = true;
  }
  assert.equal(seen.size, breeds.length); assert.equal(config.unclassified.length, 0);
  const starters = Object.values(config.paths).flatMap(p => p.starters);
  assert.equal(new Set(starters).size, 12);
  for (const p of Object.values(config.paths)) {
    assert.equal(p.tiers.length, 16); assert.equal(p.starters.length, 4);
    const regular = p.tiers.flatMap(t => t.entries.filter(id => id !== 'wildcard' && id !== 'vacant'));
    assert.equal(new Set(regular).size, regular.length);
    assert.equal(regular.length, breeds.length - starters.length - config.legendaryTier.size - config.unplaced.length);
    p.tiers.forEach((t, i) => {
      assert.equal(t.number, i + 1); assert.equal(t.entries.length, t.size);
      assert.equal(t.entries.filter(id => id === 'wildcard').length, i === 0 || i >= 4 && i < 15 ? 1 : 0);
      assert(!t.entries.some(id => starters.includes(id)));
    });
  }
  return config;
}
if (require.main === module) {
  const config = build(require('../data/dog-breeds.json').breeds);
  fs.writeFileSync(path.join(root, 'data/trainer-paths-v3.json'), JSON.stringify(config, null, 2) + '\n');
  console.log(`Validated 3 paths, 48 tiers, 12 starters, ${Object.keys(config.breeds).length} defaults; unresolved classes:`, config.unclassified.join(', '));
}
module.exports = { build, csv };
