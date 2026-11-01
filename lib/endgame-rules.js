// Stable achievement IDs: catalog growth never revokes an earned award.
const ENDGAME_ORDER = ['doggydexComplete', 'ultimateDogMaster'];

function collectionCompletion(breeds, coats, records) {
  const catalog = [...new Map(breeds.filter(breed => breed.id).map(breed => [breed.id, breed])).values()];
  const progress = new Map(records.map(record => [record.id, record]));
  let discovered = 0;
  let mastered = 0;
  for (const breed of catalog) {
    const record = progress.get(breed.id);
    const unlocked = new Set((record?.unlockedCoats || []).map(String));
    const isDiscovered = record?.discovered === true || unlocked.size > 0;
    if (isDiscovered) discovered++;
    const breedCoats = coats.filter(coat => coat.breed_id === breed.id);
    // Recompute from the current catalog; an old completed flag can be stale.
    if (isDiscovered && breedCoats.length > 0 && breedCoats.every(coat =>
      [coat.id, coat.coat_name, coat.coat_id].filter(id => id != null).some(id => unlocked.has(String(id)))
    )) mastered++;
  }
  return {
    total: catalog.length, discovered, mastered,
    doggydexComplete: catalog.length > 0 && discovered === catalog.length,
    ultimateDogMaster: catalog.length > 0 && mastered === catalog.length,
  };
}

function pendingEndgameMilestones(milestones = {}) {
  return ENDGAME_ORDER.filter(kind => milestones[kind]?.earnedAt && !milestones[kind]?.celebrationStartedAt);
}

module.exports = { ENDGAME_ORDER, collectionCompletion, pendingEndgameMilestones };
