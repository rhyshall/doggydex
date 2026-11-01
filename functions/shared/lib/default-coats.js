// Live callers must use the breed document. Bundled defaults are for offline display only.
function resolveDefaultCoat(breedId, breed, coats, offlineDefault) {
  const numericId = offlineDefault ?? breed?.default_unlock_coat;
  if (!Number.isInteger(numericId) || numericId <= 0) throw new Error(`Default coat is not configured for ${breedId}.`);
  const matches = coats.filter(c => c.breed_id === breedId && c.coat_id === numericId);
  if (matches.length !== 1) throw new Error(`Default coat is invalid for ${breedId}.`);
  return matches[0];
}

function buildTrainerCatalog(breeds, coats, config, imageAvailable, offline = false) {
  const result = {};
  const coatsByBreed = new Map();
  for (const coat of coats) {
    if (!coatsByBreed.has(coat.breed_id)) coatsByBreed.set(coat.breed_id, []);
    coatsByBreed.get(coat.breed_id).push(coat);
  }
  for (const breed of breeds) {
    const id = breed.breed_id;
    const breedCoats = coatsByBreed.get(id) || [];
    const available = breedCoats.filter(c => c.image_exists && imageAvailable(c.img_filename));
    const trainerClass = offline ? config.breeds[id]?.class || breed.class : breed.class;
    if (config.breeds[id] && !['companion', 'sleuth', 'adventurer', 'all'].includes(trainerClass)) throw new Error(`Trainer class is not configured for ${id}.`);
    const entry = { id, name: breed.breed_name || breed.breed || id, class: trainerClass, rarity: breed.rarity ?? null, coats: [] };
    // Pending catalog additions have no playable images or tier yet.
    if (breed.tier_unassigned || config.breeds[id]?.tier_unassigned) { result[id] = entry; continue; }
    if (config.breeds[id] || !offline && breed.default_unlock_coat != null) {
      const selected = resolveDefaultCoat(id, breed, breedCoats, offline ? config.breeds[id].defaultCoatId : undefined);
      if (!available.includes(selected)) {
        if (trainerClass === 'all' && config.legendaryTier.slots.some(slot => slot.breedId === id)) { result[id] = entry; continue; }
        throw new Error(`The default coat for ${entry.name} is unavailable.`);
      }
      available.splice(available.indexOf(selected), 1);
      available.unshift(selected);
    }
    entry.coats = available.map(c => ({ id: c.documentId || c.coat_name, name: c.color_name, filename: c.img_filename, order: c.coat_id }));
    result[id] = entry;
  }
  for (const id of Object.keys(config.breeds)) if (!result[id]) throw new Error(`The catalog is missing ${config.breeds[id].name}. Please retry later.`);
  return result;
}
module.exports = { resolveDefaultCoat, buildTrainerCatalog };
