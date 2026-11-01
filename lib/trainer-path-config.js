const { validateConfig } = require('./trainer-path-rules');
const PATH_IDS = ['companion', 'sleuth', 'adventurer'];
function decodeTrainerPaths(documents, breeds) {
  const settings = documents.settings;
  if (!settings) throw new Error('Trainer path settings are missing.');
  const config = {
    version: settings.version, progressionRevision: settings.progressionRevision, unlockLevels: settings.unlockLevels,
    legendaryTier: settings.legendaryTier,
    paths: Object.fromEntries(PATH_IDS.map(id => {
      if (!documents[id]) throw new Error(`Trainer path ${id} is missing.`);
      return [id, { starters: documents[id].starters, tiers: documents[id].tiers }];
    })),
    breeds: Object.fromEntries(Object.entries(breeds).map(([id, b]) => [id, {
      name: b.breed_name || b.breed || id, class: b.class,
      defaultCoatId: b.default_unlock_coat, defaultCoatName: b.default_unlock_coat_name || '',
      ...(b.tier_unassigned === true ? { tier_unassigned: true } : {}),
    }])), unclassified: [], unplaced: Object.keys(breeds).filter(id => breeds[id].tier_unassigned === true),
  };
  validateConfig(config);
  return config;
}
function encodeTrainerPaths(config) {
  validateConfig(config);
  return { ...config.paths, settings: { version: config.version, progressionRevision: config.progressionRevision, unlockLevels: config.unlockLevels, legendaryTier: config.legendaryTier } };
}
module.exports = { decodeTrainerPaths, encodeTrainerPaths };
