// Offers are shuffled and persisted by the authoritative progression transaction.
// Preserve already selected cards when resuming an older, paginated offer.
function classCardIds(ids, selectedIds = []) {
  const unique = [...new Set(ids)];
  const selected = new Set(selectedIds);
  const kept = unique.filter(id => selected.has(id)).slice(0, 9);
  const visible = new Set([...kept, ...unique.filter(id => !selected.has(id)).slice(0, 9 - kept.length)]);
  return unique.filter(id => visible.has(id));
}
function classCardRarity(tier) {
  return Number.isInteger(tier) && tier >= 12 && tier <= 16 ? 'Ultra Rare!' : tier === 9 || tier === 10 || tier === 11 ? 'Rare!' : null;
}
module.exports = { classCardIds, classCardRarity };
