// Presentation only: never grant coats or change quiz/tier eligibility.
function getExpandableBreedIds(breeds) {
  return breeds.filter(breed => breed.isDiscovered && !breed.isLocked && !breed.isWildcardSlot && breed.totalCoats > 0).map(breed => breed.id);
}

function toggleVisibleBreedExpansion(current, ids) {
  if (!ids.length) return current;
  const collapse = ids.every(id => current.has(id));
  const next = new Set(current);
  for (const id of ids) {
    if (collapse) next.delete(id); else next.add(id);
  }
  return next;
}

function getUnlockedTierNumbers(sections, tierProgress) {
  return new Set(sections.filter(section => !section.isLegendary && section.breeds.some(breed => !breed.isLocked))
    .map(section => tierProgress.get(section.sectionKey)?.tierNumber).filter(Number.isInteger));
}

module.exports = { getExpandableBreedIds, toggleVisibleBreedExpansion, getUnlockedTierNumbers };
