// Receipt IDs are also presentation IDs: retries cannot manufacture new events.
export function confirmedQuizEvents(receipt, variantsByBreed = {}) {
  const { operation, reward } = receipt;
  const answer = operation.answer || {};
  const variants = variantsByBreed[answer.breedName] || [];
  const coats = (reward.newlyUnlockedCoats || []).map(id => {
    const variant = variants.find(item => String(item.id) === String(id));
    return { id, name: variant?.coatDisplayName || variant?.coat || String(id).replaceAll('_', ' '), imageSource: variant?.uri };
  });
  const primary = coats[0];
  const answered = variants.find(item => String(item.id) === String(answer.answeredCoatId));
  // The committed award is authoritative, including receipts from older servers
  // that granted a default coat instead of the answered coat on first discovery.
  const discoveryCoatId = primary?.id ?? answer.answeredCoatId;
  const imageSource = primary ? primary.imageSource : answered?.uri;
  const common = { breedId: answer.breedId, name: answer.breedName, imageSource, coatName: primary?.name || answered?.coatDisplayName || answered?.coat || (discoveryCoatId ? String(discoveryCoatId).replaceAll('_', ' ') : undefined) };
  const events = reward.didCompleteBreed ? [{ ...common, type: 'complete', coatId: discoveryCoatId, isNewBreed: reward.isNewBreed }]
    : reward.isNewBreed ? [{ ...common, type: coats.length ? 'combined' : 'breed', coatId: discoveryCoatId }]
      : coats.map(coat => ({ ...common, type: 'coat', coatId: coat.id, coatName: coat.name, name: `${answer.breedName} - ${coat.name}`, imageSource: coat.imageSource }));
  return [...events, ...(reward.rankUps || []).map(rank => ({ type: 'rank', name: rank.name, level: rank.minLevel, emoji: rank.emoji, newBreedCount: rank.newBreedCount, allBreedsEligible: rank.allBreedsEligible }))]
    .map((event, index) => ({ ...event, id: `${operation.id}:${index}` }));
}

export function confirmedQuizMessages(receipt) {
  const { operation, reward } = receipt;
  const messages = [];
  if (reward.starterBonusXP > 0) messages.push({ text: `Starter Bonus! +${reward.starterBonusXP} XP`, sound: null });
  // The dedicated legendary reveal owns its discovery feedback and sound.
  if (!reward.legendaryBreedIds?.length) {
    if (reward.isNewBreed) messages.push({ text: `Discovered ${operation.answer.breedName}!`, sound: 'DISCOVERY' });
    else if (reward.newlyUnlockedCoats?.length) messages.push({ text: `New coat! ${operation.answer.breedName}`, coat: true, sound: null });
    if (reward.didCompleteBreed) messages.push({ text: `${operation.answer.breedName} complete!`, sound: 'BREED_COMPLETE' });
  }
  if (reward.didLevelUp) {
    for (let level = reward.previousLevel + 1; level <= reward.level; level++) messages.push({ text: `Woof! Level ${level}!`, level, sound: 'LEVEL_UP' });
  }
  for (const rank of reward.rankUps || []) {
    messages.push({ text: `New trainer rank: ${rank.name}!`, rank, sound: null });
  }
  return messages;
}
