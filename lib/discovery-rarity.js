// Only explicit catalog metadata can opt into a rarity celebration.
function discoveryPresentation(breed) {
  const rarity = typeof breed?.rarity === 'string' ? breed.rarity.trim().toLowerCase().replace(/[ _]/g, '-') : '';
  if (rarity === 'ultra-rare') return { title: 'Ultra-Rare Discovery!', accent: '#FFA51F', glow: '#FFA51F55', sparkleSize: 36 };
  if (rarity === 'rare') return { title: 'Rare Discovery!', accent: '#79649E', glow: '#79649E38', sparkleSize: 28 };
  return { title: 'New Friend Discovered!', accent: '#FFA51F', glow: '#FFA51F30', sparkleSize: 28 };
}
module.exports = { discoveryPresentation };
