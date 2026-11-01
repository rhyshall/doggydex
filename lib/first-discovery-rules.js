import { isBreedEligibleForLevel } from './progression-rules.js';

export const FIRST_DISCOVERY_VERSION = 2;
export const TRAINER_STYLES = Object.freeze({
  sleuth: { name: 'Sleuth', icon: 'psychology' },
  companion: { name: 'Companion', icon: 'favorite', breeds: ['golden_retriever', 'labrador_retriever', 'french_bulldog'], bonusCount: 2, bonusTitle: 'COMPANION BONUS UNLOCKED', bonusCopy: 'Every good companion needs some friends.' },
  clever: { name: 'Sleuth', icon: 'psychology', breeds: ['border_collie', 'german_shepherd', 'poodle'], bonusCount: 2, bonusTitle: 'SLEUTH BONUS UNLOCKED', bonusCopy: 'You already know your first breed better than most.' },
  adventurer: { name: 'Adventurer', icon: 'explore', breeds: ['siberian_husky', 'beagle', 'dalmatian'], bonusCount: 3, bonusTitle: 'ADVENTURER BONUS UNLOCKED', bonusCopy: "You're already exploring beyond your current tier." },
});

export function needsFirstDiscovery(profile) {
  if (profile?.onboarding?.firstDiscoveryVersion === 3) return Boolean(profile.username) && profile.trainerPathState?.stage !== 'complete';
  return [1, FIRST_DISCOVERY_VERSION].includes(profile?.onboarding?.firstDiscoveryVersion)
    && profile.onboarding.hasCompletedGuidedTutorial === true
    && profile.firstDiscoverySetup?.stage !== 'complete';
}

export function shouldResumeFirstDiscovery({ profile, pathname, loading, error, verificationRequired }) {
  // Quiz owns its tutorial handoff. Authentication and username setup take precedence.
  const excluded = ['/first-discovery', '/quiz', '/login', '/signup', '/oauthredirect', '/verify-email', '/username-setup'];
  return !loading && !error && !verificationRequired && Boolean(pathname)
    && !excluded.includes(pathname) && needsFirstDiscovery(profile);
}

export function sampleUnique(items, count, random = Math.random) {
  const pool = [...new Set(items)];
  if (pool.length < count) throw new Error('Not enough available discoveries. Please try again after the catalog updates.');
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

// Use live coat document IDs, just like quiz rewards; only offer bundled, playable images.
export function buildFirstDiscoveryCatalog(breeds, coats, hasImage) {
  const catalog = {};
  breeds.forEach(({ id, data }) => {
    const breedId = data.breed_id || id;
    const level = Number(data.progress_rank ?? data.progressRank);
    if (!Number.isInteger(level) || level < 1 || !Number.isInteger(data.default_unlock_coat) || data.default_unlock_coat <= 0) return;
    catalog[breedId] = { id: breedId, name: data.breed_name || breedId, class: data.class, defaultCoatId: data.default_unlock_coat, level, coats: [] };
  });
  coats.forEach(({ id, data }) => {
    const breed = catalog[data.breed_id];
    if (!breed || !data.image_exists || !hasImage(data.img_filename)) return;
    const preference = data.coat_id === breed.defaultCoatId ? 1 : 0;
    breed.coats.push({ id, name: data.color_name || data.coat_color || data.coat_name || id, filename: data.img_filename, preference, order: Number(data.coat_id) || Number.MAX_SAFE_INTEGER });
  });
  Object.values(catalog).forEach(breed => breed.coats.sort((a, b) => b.preference - a.preference || a.order - b.order || a.id.localeCompare(b.id)));
  // Both onboarding flows use the breed default; unavailable defaults are never substituted.
  return Object.fromEntries(Object.entries(catalog).filter(([, breed]) => breed.coats.length
    && breed.coats[0].order === breed.defaultCoatId));
}

export function getStarterChoices(catalog, excluded = [], random = Math.random) {
  return Object.entries(TRAINER_STYLES).filter(([style]) => style !== 'sleuth').map(([style, config]) => ({
    style,
    breedId: sampleUnique(config.breeds.filter(id => catalog[id]?.level === 1 && !excluded.includes(id)
      && (style !== 'clever' || catalog[id].coats.length >= 1 + config.bonusCount)), 1, random)[0],
  }));
}

export function isQuizBreedEligible(progressRank, playerLevel, breedId, earlyBreedIds = []) {
  return isBreedEligibleForLevel(progressRank, playerLevel)
    || earlyBreedIds.includes(breedId);
}
