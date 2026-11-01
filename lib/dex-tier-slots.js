// Collection presentation only. Never grant a breed or alter its unlock rules.
function withDexWildcardSlots(breeds, profile, config) {
  const path = profile?.onboarding?.firstDiscoveryVersion === 3 && config.paths[profile.selectedTrainerPath];
  if (!path) return breeds;
  const ranked = breeds.filter(breed => breed.isLegendary || breed.progressRank != null);
  for (const tier of path.tiers) {
    if (!tier.entries.includes('wildcard')) continue;
    const assigned = profile.trainerPathState?.wildcardAssignments?.[tier.number];
    if (assigned && ranked.some(breed => breed.id === assigned)) continue;
    ranked.push({ id: `wildcard-slot-${tier.number}`, name: 'Wildcard', isWildcardSlot: true,
      isLegendary: false, progressRank: config.unlockLevels[tier.number - 1], tierNumber: tier.number });
  }
  return ranked;
}

function dexTierPosition(breed, entries) {
  const index = entries.indexOf(breed.isWildcardSlot ? 'wildcard' : breed.id);
  // Assigned wildcards are absent from the regular entries, so use their slot.
  return index >= 0 ? index : entries.indexOf('wildcard');
}

function dexTypePosition(breed, selectedType) {
  const types = ['companion', 'sleuth', 'adventurer'];
  const start = Math.max(0, types.indexOf(String(selectedType || '').toLowerCase()));
  const index = types.indexOf(breed.trainerClass);
  // Unassigned wildcard slots and breeds shared by all paths follow the types.
  return index < 0 ? types.length : (index - start + types.length) % types.length;
}

module.exports = { withDexWildcardSlots, dexTierPosition, dexTypePosition };
