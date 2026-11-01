// Starter membership is independent of normal progression assignments.
const STARTER_POOL = Object.freeze({
  companion: Object.freeze(['golden_retriever', 'labrador_retriever', 'french_bulldog', 'pomeranian']),
  sleuth: Object.freeze(['border_collie', 'german_shepherd', 'poodle', 'rottweiler']),
  adventurer: Object.freeze(['siberian_husky', 'australian_shepherd', 'beagle', 'greyhound']),
});
const STARTER_IDS = new Set(Object.values(STARTER_POOL).flat());
const OPENING_ROUNDS = Object.freeze([1, 1, 1, 2, 2, 3, 'wild', 'wild', 'wild']);
const RARITY_BANDS = Object.freeze([
  Object.freeze({ name: 'common', min: 1, max: 4, weight: 50 }),
  Object.freeze({ name: 'uncommon', min: 5, max: 8, weight: 30 }),
  Object.freeze({ name: 'rare', min: 9, max: 11, weight: 15 }),
  Object.freeze({ name: 'ultra-rare', min: 12, max: 15, weight: 5 }),
]);

function getStarterCategory(breedId) {
  return Object.keys(STARTER_POOL).find(category => STARTER_POOL[category].includes(breedId)) || null;
}

function getDiscoveryRarity(tier) {
  return RARITY_BANDS.find(band => Number.isInteger(tier) && tier >= band.min && tier <= band.max)?.name || null;
}

// catalog entries must have an explicit tier (1–15), not an unlock level.
// Callers persist offers before displaying cards so retries cannot reroll them.
function drawOpeningCards(catalog, roundIndex, discoveredIds = [], random = Math.random, category = null) {
  const round = OPENING_ROUNDS[roundIndex];
  if (!Number.isInteger(roundIndex) || round === undefined) throw new Error('Invalid opening discovery round.');
  const excluded = new Set([...STARTER_IDS, ...discoveredIds]);
  const unique = new Map(catalog.map(breed => [breed.id, breed]));
  let pool = [...unique.values()].filter(breed => !excluded.has(breed.id)
    && getDiscoveryRarity(breed.tier) && (round === 'wild' || breed.tier === round)
    && (!isExpeditionRound(category, roundIndex) || breed.tier >= 7));
  if (pool.length < 3) throw new Error('Not enough undiscovered breeds for three mystery cards.');
  const cards = [];
  for (let slot = 0; slot < 3; slot++) {
    let candidates = pool;
    if (round === 'wild') {
      // Exhausted bands are omitted and remaining weights are renormalized.
      const available = RARITY_BANDS.filter(band => pool.some(breed => breed.tier >= band.min && breed.tier <= band.max));
      let roll = random() * available.reduce((sum, band) => sum + band.weight, 0);
      const band = available.find(item => { roll -= item.weight; return roll < 0; }) || available[available.length - 1];
      candidates = pool.filter(breed => breed.tier >= band.min && breed.tier <= band.max);
    }
    const selected = candidates[Math.floor(random() * candidates.length)];
    cards.push(selected.id);
    pool = pool.filter(breed => breed.id !== selected.id);
  }
  return cards;
}

function isExpeditionRound(category, roundIndex) {
  return category === 'adventurer' && roundIndex === 7;
}

function makeOpeningOffer(catalog, roundIndex, discoveredIds, category, random = Math.random) {
  const breedIds = drawOpeningCards(catalog, roundIndex, discoveredIds, random, category);
  return {
    breedIds,
    clueSlot: category === 'sleuth' && roundIndex >= 6 ? Math.floor(random() * 3) : null,
    expedition: isExpeditionRound(category, roundIndex),
  };
}

function assignUnchosenStarters(firstDogId, random = Math.random) {
  if (!getStarterCategory(firstDogId)) throw new Error('Choose a valid First Dog.');
  return Object.fromEntries([...STARTER_IDS].filter(id => id !== firstDogId).map(id => [id, 1 + Math.floor(random() * 15)]));
}

module.exports = { STARTER_POOL, OPENING_ROUNDS, RARITY_BANDS, getStarterCategory, getDiscoveryRarity, drawOpeningCards, makeOpeningOffer, isExpeditionRound, assignUnchosenStarters };
