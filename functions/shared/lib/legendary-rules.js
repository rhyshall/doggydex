// Discovery of one coat counts; completing every coat is not required.
function eligibleLegendaryBreeds(profile, progress, breeds, legendaryTier, rewardAvailable = () => true) {
  if (profile.trainerPathState?.version !== 3 || profile.trainerPathState.stage !== 'complete') return [];
  const slots = legendaryTier.slots;
  const chosen = slots.find(slot => slot.class === profile.selectedTrainerPath);
  if (!chosen) return [];
  const legendaryIds = new Set(slots.map(slot => slot.breedId));
  const discovered = id => progress[id]?.discovered === true || progress[id]?.unlockedCoats?.length > 0;
  const complete = trainerClass => {
    const required = Object.entries(breeds).filter(([id, breed]) => breed.class === trainerClass && !breed.tier_unassigned && !legendaryIds.has(id));
    return required.length > 0 && required.every(([id]) => discovered(id));
  };
  return [chosen, ...slots.filter(slot => slot !== chosen)]
    .filter(slot => !discovered(slot.breedId) && rewardAvailable(slot.breedId) && (slot.class === 'all' ? ['companion', 'sleuth', 'adventurer'].every(complete) : complete(slot.class))).map(slot => slot.breedId);
}
// Availability is not ownership. Keep the acknowledgement on the server so
// retries, another device, or an interrupted celebration cannot lose the event.
function legendaryAvailabilityUpdate(profile, eligibleIds, legendaryTier) {
  const state = profile.trainerPathState;
  const available = state?.legendaryAvailableBreedIds || [];
  const additions = eligibleIds.filter(id => !available.includes(id));
  if (!additions.length) return null;
  const classes = legendaryTier.slots.filter(slot => additions.includes(slot.breedId)).map(slot => slot.class);
  const pendingClasses = [...new Set([...(state?.pendingClassCompletions || []), ...classes])];
  // The overall achievement celebrates every class; availability still records
  // every legendary unlock, even when its individual announcement is absorbed.
  return { ...state, revision: (state?.revision || 0) + 1,
    legendaryAvailableBreedIds: [...new Set([...available, ...additions])],
    pendingClassCompletions: pendingClasses.includes('all') ? ['all'] : pendingClasses,
  };
}
module.exports = { eligibleLegendaryBreeds, legendaryAvailabilityUpdate };
