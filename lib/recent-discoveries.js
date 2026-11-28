// Entries are newest first. Only actual grants belong here, never repeat answers.
function prependDiscoveries(previous, additions) {
  const normalize = entry => ({
    coatId: String(entry?.coatId ?? entry ?? '').trim(),
    breedId: String(entry?.breedId ?? '').trim(),
  });
  const seen = new Set();
  return [...additions.slice().reverse(), ...(Array.isArray(previous) ? previous : [])]
    .map(normalize)
    .filter(entry => {
      if (!entry.coatId || seen.has(entry.coatId)) return false;
      seen.add(entry.coatId);
      return true;
    }).slice(0, 20);
}

module.exports = { prependDiscoveries };
