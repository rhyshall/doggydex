const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
// Root lib/data files are authoritative. Deployment packages copies because
// Firebase uploads functions/ in isolation; never hand-edit functions/shared/.
for (const name of ['data/trainer-paths-v3.json', 'data/opening-breed-tiers.json', 'data/breed-progress-ranks.json', 'lib/personalized-progression.js', 'lib/trainer-path-rules.js', 'lib/progression-rules.js', 'lib/recent-discoveries.js', 'lib/quiz-exploration.js', 'lib/default-coats.js', 'lib/legendary-rules.js', 'lib/trainer-path-config.js']) {
  const target = path.join(root, 'functions/shared', name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, name), target);
}
console.log('Prepared shared trainer configuration and rules for Firebase deployment.');
