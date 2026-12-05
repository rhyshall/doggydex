// Data only: expanding the collection never creates coat components here.
function buildDexListRows(breeds, view, tierProgress) {
  return breeds.map((breed, index) => {
    const previous = breeds[index - 1];
    const letter = breed.name.trim().charAt(0).toUpperCase();
    const tier = tierProgress.get(breed.isLegendary ? 'legendary' : breed.progressRank);
    return {
      id: String(breed.id), breed, letter, tier,
      startsLetter: view === 'az' && letter !== previous?.name.trim().charAt(0).toUpperCase(),
      startsTier: view === 'tier' && (!previous || breed.isLegendary !== previous.isLegendary || breed.progressRank !== previous.progressRank),
      first: index === 0,
    };
  });
}

function findDexSectionIndex(rows, view, key) {
  return rows.findIndex(row => view === 'az' ? row.letter === key : !row.breed.isLegendary && row.tier?.tierNumber === key);
}

const DEX_LIST_CONFIG = Object.freeze({
  drawDistance: 640,
  maxItemsInRecyclePool: 4,
  // The keyed anchor controller is the sole scroll-position owner.
  maintainVisibleContentPosition: { disabled: true },
});

module.exports = { buildDexListRows, findDexSectionIndex, DEX_LIST_CONFIG };
