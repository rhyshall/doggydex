const { STARTER_POOL, OPENING_ROUNDS, getStarterCategory, getDiscoveryRarity, makeOpeningOffer, assignUnchosenStarters } = require('./opening-discovery-rules');

// Pure state transition. Persistence commits its grants and profile patch atomically.
function transitionOpeningDiscovery(profile, catalog, progress, action, random = Math.random) {
  if (profile?.onboarding?.firstDiscoveryVersion !== 2 || !profile.onboarding.hasCompletedGuidedTutorial) return null;
  const current = profile.firstDiscoverySetup;
  if (current?.stage === 'complete') return null;
  const discovered = new Set([
    ...Object.entries(progress).filter(([, record]) => record.discovered || record.unlockedCoats?.length).map(([id]) => id),
    ...(profile.openingDiscoveryBreedIds || []),
  ]);
  if (!current) {
    if (action.type !== 'prepare') throw new Error('Load your starter choices first.');
    const choices = Object.entries(STARTER_POOL).flatMap(([category, ids]) => ids.map(breedId => ({ category, breedId })));
    if (choices.some(choice => !catalog[choice.breedId]?.coats.length)) throw new Error('The starter catalog is incomplete. Please retry later.');
    return { patch: { firstDiscoverySetup: { version: 2, stage: 'choose', round: 0, choices, selections: [], bonusUsed: false } }, grants: [] };
  }
  if (action.type === 'prepare') return null;
  // Stale taps, transaction retries and another device cannot advance a later round.
  if (action.stage !== current.stage || action.round !== current.round) return null;
  const setup = { ...current };
  const patch = {};
  const grants = [];
  function grant(breedId, bonus = false) {
    const breed = catalog[breedId];
    if (!breed?.coats.length || discovered.has(breedId)) throw new Error('This discovery is no longer available. Please reload.');
    const coatId = breed.coats[0].id;
    grants.push({ breedId, coatId });
    discovered.add(breedId);
    patch.openingDiscoveryBreedIds = [...new Set([...(profile.openingDiscoveryBreedIds || []), ...grants.map(item => item.breedId)])];
    return { breedId, coatId, tier: breed.tier ?? null, rarity: getDiscoveryRarity(breed.tier), bonus };
  }
  function offer() {
    setup.offer = makeOpeningOffer(Object.values(catalog), setup.round, [...discovered], profile.starterCategory, random);
    setup.stage = 'pick';
  }
  function nextRound() {
    setup.round++;
    if (setup.round === OPENING_ROUNDS.length) {
      // Only generated after all selections, then persisted with the summary state.
      patch.starterTierAssignments = profile.starterTierAssignments || assignUnchosenStarters(profile.firstDiscovery.breedId, random);
      setup.stage = 'summary';
      setup.discoveredTotal = discovered.size;
    } else if (setup.round === 6) setup.stage = 'wild-intro';
    else offer();
  }
  if (action.type === 'select' && setup.stage === 'choose') {
    if (!getStarterCategory(action.breedId)) throw new Error('Choose a starter breed.');
    setup.selectedBreedId = action.breedId;
  } else if (action.type === 'confirm' && setup.stage === 'choose') {
    const category = getStarterCategory(action.breedId);
    if (!category) throw new Error('Choose a starter breed.');
    const selection = grant(action.breedId);
    setup.selectedBreedId = action.breedId;
    setup.stage = 'first-reveal';
    patch.starterCategory = category;
    patch.trainerStyle = category;
    patch.firstDiscovery = { breedId: action.breedId, breedName: catalog[action.breedId].name, coatId: selection.coatId, isFirstDog: true, category };
  } else if (action.type === 'continue' && ['first-reveal', 'wild-intro'].includes(setup.stage)) {
    offer();
  } else if (action.type === 'pick' && ['pick', 'companion-pick'].includes(setup.stage)) {
    const bonus = setup.stage === 'companion-pick';
    if (!Number.isInteger(action.slot) || action.slot < 0 || action.slot > 2 || (bonus && action.slot === setup.selectedSlot)) throw new Error('Choose an available mystery card.');
    const selection = grant(setup.offer.breedIds[action.slot], bonus);
    setup.selections = [...setup.selections, selection];
    if (bonus) {
      setup.bonusSlot = action.slot;
      setup.bonusUsed = true;
      setup.stage = 'companion-reveal';
    } else {
      setup.selectedSlot = action.slot;
      setup.bonusSlot = null;
      setup.stage = 'reveal';
      if (profile.starterCategory === 'sleuth' && setup.round >= 6 || setup.offer.expedition) setup.bonusUsed = true;
    }
  } else if (action.type === 'continue' && setup.stage === 'reveal') {
    if (profile.starterCategory === 'companion' && setup.round === 2 && !setup.bonusUsed) setup.stage = 'companion-pick';
    else nextRound();
  } else if (action.type === 'continue' && setup.stage === 'companion-reveal') {
    nextRound();
  } else if (action.type === 'finish' && setup.stage === 'summary') {
    setup.stage = 'complete';
  } else return null;
  patch.firstDiscoverySetup = setup;
  return { patch, grants };
}

module.exports = { transitionOpeningDiscovery };
