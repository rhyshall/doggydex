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
  if (!discovered(chosen.breedId) && !complete(chosen.class)) return [];
  return [chosen, ...slots.filter(slot => slot !== chosen)]
    .filter(slot => !discovered(slot.breedId) && rewardAvailable(slot.breedId) && (slot.class === 'all' ? ['companion', 'sleuth', 'adventurer'].every(complete) : complete(slot.class))).map(slot => slot.breedId);
}
module.exports = { eligibleLegendaryBreeds };
