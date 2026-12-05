const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
function load(file, bindings = {}) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [() => ({ visitor: {
      ImportDeclaration(path) { path.remove(); },
      ExportNamedDeclaration(path) { if (path.node.declaration) path.replaceWith(path.node.declaration); else path.remove(); },
      ExportDefaultDeclaration(path) { path.replaceWith(path.node.declaration); },
    } }), ['@babel/plugin-transform-react-jsx', { runtime: 'classic' }]],
  });
  const context = vm.createContext({ Date, ...bindings });
  vm.runInContext(code, context);
  return context;
}
const progression = load('lib/progression-store.js', { ...require('../lib/progression-rules'), breedProgressRanks: require('../data/breed-progress-ranks.json') });
for (const rank of vm.runInContext('TRAINER_RANKS', progression)) {
  assert(!/[?\uFFFD]/u.test(rank.name + rank.emoji), `Corrupt rank text: ${rank.name}`);
  assert(/\p{Extended_Pictographic}/u.test(rank.emoji), `Missing rank symbol: ${rank.name}`);
}
// Check every boundary through the highest unlocks and well beyond them.
let levelStartXP = 0;
for (let level = 1; level <= 300; level++) {
  const cost = require('../lib/progression-rules').xpRequiredForLevel(level);
  const earlyCosts = [250, 256, 262, 268, 274, 280, 286, 292, 298];
  assert.equal(cost, earlyCosts[level - 1] ?? 225 + (level - 1) * 9, 'Modest opening adjustment ends at level 10');
  assert.equal(cost, require('../functions/shared/lib/progression-rules').xpRequiredForLevel(level), 'Deployed and client formulas match');
  for (const [xp, expected] of [[levelStartXP, level], [levelStartXP + cost - 1, level], [levelStartXP + cost, level + 1]]) {
    assert.equal(progression.getLevelProgress(xp).level, expected);
    assert.equal(require('../lib/trainer-path-rules').levelForXP(xp), expected, 'Server and UI agree at each boundary');
  }
  levelStartXP += cost;
}
const leaderboard = load('lib/leaderboard-store.js');
const photo = load('lib/profile-photo.js');
const discovery = load('lib/first-discovery-rules.js');
const summary = load('lib/trainer-profile.js', {
  TRAINER_RANKS: vm.runInContext('TRAINER_RANKS', progression),
  xpRequiredForLevel: require('../lib/progression-rules').xpRequiredForLevel,
  dogBreeds: require('../data/dog-breeds.json'),
  getLevelProgress: progression.getLevelProgress, getNextTrainerRank: progression.getNextTrainerRank,
  getUtcWeekKey: leaderboard.getUtcWeekKey, resolveProfilePhotoURL: photo.resolveProfilePhotoURL,
  TRAINER_STYLES: vm.runInContext('TRAINER_STYLES', discovery),
});
const date = new Date('2026-09-26T12:00:00Z');
assert.equal(summary.getTrainerProfile({}).quizAccuracy, null, 'Missing history is unavailable, not fabricated');
assert.equal(summary.getTrainerProfile({ quizStats: { correctAnswers: 0, trackedCorrectAnswers: 0, totalAnswers: 0 } }).quizAccuracy, 0);
assert.equal(summary.getTrainerProfile({ quizStats: { correctAnswers: 2, totalAnswers: 3 } }).quizAccuracy, 67, 'Reliable complete totals use correct / total');
assert.equal(summary.getTrainerProfile({ quizStats: { correctAnswers: null, totalAnswers: null } }).quizAccuracy, null);
assert.equal(summary.getTrainerProfile({ quizStats: {} }).correctAnswers, null, 'Missing values are not fabricated zeros');
assert.equal(summary.getTrainerProfile({ quizStats: { correctAnswers: 100, totalAnswers: 3, historicalAccuracyUnavailable: true } }).quizAccuracy, null, 'Correct-only history cannot establish accuracy');
const counted = summary.getTrainerProfile({ quizStats: { correctAnswers: 103, trackedCorrectAnswers: 2, totalAnswers: 3, historicalAccuracyUnavailable: true } });
assert.equal(counted.correctAnswers, 103, 'Lifetime correct count retains historical answers');
assert.equal(counted.quizAccuracy, 67, 'Accuracy uses matching tracked numerator and denominator');
assert.equal(counted.historicalAccuracyUnavailable, true);

const data = {
  username: 'Scout', totalXP: 275, highScore: 999, bestStreak: 999, leaderboardEligible: true,
  competitiveRecords: { highScore: 40, bestStreak: 12, weeklyHighScore: 20, weeklyScoreWeek: leaderboard.getUtcWeekKey(date) },
  weeklyHighScore: 20, weeklyScoreWeek: leaderboard.getUtcWeekKey(date),
  firstDiscovery: { breedName: 'Beagle', chosenAt: { toDate: () => date } }, trainerStyle: 'adventurer',
  createdAt: { toDate: () => date }, email: 'private@example.com',
  adventurerBreedIds: ['secret'], profilePhotoBase64: 'photo', profilePhotoContentType: 'image/png',
};
const model = summary.getTrainerProfile(data, date);
assert.equal(model.graduatedTrainerClass, null);
assert.equal(summary.getTrainerProfile({ ...data, trainerPathState: { graduation: { trainerClass: 'sleuth', status: 'celebrated' } } }).graduatedTrainerClass, 'Sleuth');
assert.equal(summary.getTrainerProfile({ ...data, trainerPathState: { graduation: { trainerClass: 'sleuth', status: 'pending' } } }).graduatedTrainerClass, null);
assert.equal(model.progress.level, 2);
assert.equal(model.progress.currentLevelXP, 25);
assert.equal(model.progress.xpRemaining, 231);
assert(model.rankPercentage > 0 && model.rankPercentage < 100);
assert(model.rankXPRemaining > model.progress.xpRemaining);
const xpAt = level => Array.from({ length: level - 1 }, (_, i) => require('../lib/progression-rules').xpRequiredForLevel(i + 1)).reduce((a, b) => a + b, 0);
const expectedRanks = [
  [
    1,
    "Puppy Trainee"
  ],
  [
    5,
    "Treat Pouch Apprentice"
  ],
  [
    9,
    "Certified Belly-Rub Technician"
  ],
  [
    14,
    "Dog Walker"
  ],
  [
    19,
    "Kennel Assistant"
  ],
  [
    24,
    "Unlicensed Barkitect"
  ],
  [
    28,
    "Chief Treat Officer"
  ],
  [
    32,
    "Dog Trainer"
  ],
  [
    36,
    "Dog Detective"
  ],
  [
    40,
    "Supreme Dog Park Supervisor"
  ],
  [
    44,
    "Senior Snoopervisor"
  ],
  [
    48,
    "Director of Barketing"
  ],
  [
    52,
    "Furensic Mastermind"
  ],
  [
    56,
    "Sherlock Bones"
  ],
  [
    62,
    "Canine Connoisseur"
  ],
  [
    67,
    "Canine Virtuoso"
  ],
  [
    72,
    "Canine Elite"
  ],
  [
    77,
    "The Furminator"
  ],
  [
    82,
    "The Bark Knight"
  ],
  [
    90,
    "Alpha of the Pack"
  ],
  [
    100,
    "Top Dog"
  ],
  [
    110,
    "DoggyDex Champion"
  ],
  [
    130,
    "DoggyDex Legend"
  ],
  [
    150,
    "DoggyDex Wizard"
  ],
  [
    175,
    "DoggyDex Grandmaster"
  ],
  [
    200,
    "DoggyDex Mythic"
  ],
  [
    225,
    "DoggyDex Immortal"
  ],
  [
    250,
    "DoggyDex Eternal"
  ]
];
assert.equal(vm.runInContext('TRAINER_RANKS.length', progression), expectedRanks.length);
for (const [index, [level, name]] of expectedRanks.entries()) {
  const input = { totalXP: xpAt(level), trainerRank: 'outdated cached title', level: 1 };
  const before = JSON.stringify(input);
  const profile = summary.getTrainerProfile(input, date);
  assert.equal(profile.progress.rank, name, `Rank at level ${level}`);
  assert.equal(profile.progress.level, level);
  assert.equal(profile.totalXP, input.totalXP);
  assert.equal(JSON.stringify(input), before, 'Reading a rank never mutates saved progression');
  assert.equal(profile.nextRank?.name ?? null, expectedRanks[index + 1]?.[1] ?? null);
  if (level > 1) {
    assert.equal(progression.getLevelProgress(xpAt(level) - 1).rank, expectedRanks[index - 1][1]);
    const notifications = progression.getTrainerRankUps(level - 1, level);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].name, name);
  }
}
assert.deepEqual(Array.from(progression.getTrainerRankUps(99, 251), rank => rank.name), expectedRanks.filter(([level]) => level >= 100).map(([, name]) => name));
assert.deepEqual(Array.from(progression.getTrainerRankUps(23, 32), rank => rank.name), ['Unlicensed Barkitect', 'Chief Treat Officer', 'Dog Trainer'], 'Multi-rank gains follow the updated rank order');
assert.equal(progression.getTrainerRankUps(250, 300).length, 0, 'No duplicate rank award after the final milestone');
const beyondFinalRank = summary.getTrainerProfile({ totalXP: xpAt(300) + 50 }, date);
assert.equal(beyondFinalRank.progress.rank, 'DoggyDex Eternal');
assert.equal(beyondFinalRank.progress.level, 300);
assert.equal(beyondFinalRank.progress.currentLevelXP, 50);
assert(beyondFinalRank.progress.xpRemaining > 0, 'Leveling continues past the final rank');
assert.equal(beyondFinalRank.nextRank, null);
assert.equal(beyondFinalRank.rankPercentage, 100);
const atDogWalker = summary.getTrainerProfile({ totalXP: xpAt(14) }, date);
assert.equal(atDogWalker.rankPercentage, 0);
assert.equal(atDogWalker.nextRank.name, 'Kennel Assistant');
assert.equal(atDogWalker.rankXPRemaining, xpAt(19) - xpAt(14));
const topRank = summary.getTrainerProfile({ totalXP: xpAt(250) }, date);
assert.equal(topRank.nextRank, null);
assert.equal(topRank.rankPercentage, 100);
assert.equal(topRank.rankXPRemaining, 0);
const firstDogProfile = summary.getTrainerProfile({ ...data, firstDiscovery: { breedId: 'labrador_retriever', coatId: 'labrador_retriever__black' } }, date);
assert(firstDogProfile.firstDiscoveryImage?.endsWith('.jpg'));
assert.equal(summary.getTrainerProfile({ ...data, firstDiscovery: { breedId: 'labrador_retriever', coatId: 'unknown' } }, date).firstDiscoveryImage, null);
assert(model.nextRank.minLevel > model.progress.level);
assert.equal(model.firstDiscoveryName, 'Beagle');
assert.equal(model.firstDiscoveryDate, date);
assert.equal(legacyDate(), null);
function legacyDate() { return summary.getTrainerProfile({ firstDiscovery: { chosenAt: { toDate: () => new Date('invalid') } } }).firstDiscoveryDate; }
assert.equal(model.trainerStyle.name, 'Adventurer');
assert.equal(model.weeklyHighScore, 20);
assert.equal(model.photoURL, 'data:image/png;base64,photo');
assert.equal(model.email, undefined);
assert.equal(model.adventurerBreedIds, undefined);
assert.equal(summary.getTrainerProfile({ ...data, competitiveRecords: { ...data.competitiveRecords, weeklyScoreWeek: 'old' } }, date).weeklyHighScore, 0);
const legacy = summary.getTrainerProfile({ totalXP: -1, bestStreak: Infinity }, date);
assert.equal(legacy.progress.level, 1);
assert.equal(legacy.bestStreak, 0);
assert.equal(legacy.firstDiscoveryName, null);
assert.equal(legacy.trainerStyle, null);
assert.equal(legacy.joinedDate, null);

const element = (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } });
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.props?.children || []).flatMap(nodes)];
function screen(requestedUid) {
  let state = [], cursor = 0, effect, authCallback, snapshotCallback, snapshotError, cleanup;
  const reads = [], routes = [];
  const auth = { currentUser: { uid: 'self' } };
  const host = load('app/profile.jsx', {
    TRAINER_CLASS_PRESENTATION: vm.runInContext('TRAINER_CLASS_PRESENTATION', load('lib/trainer-class-presentation.js')),
    React: { createElement: element },
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }]; },
    useEffect(fn) { effect = fn; },
    useLocalSearchParams: () => ({ uid: requestedUid }),
    useReducedMotion: () => false, RunDiscoveriesModal: 'DiscoveryViewer',
    loadPublicTrainer: uid => { reads.push('public:' + uid); return { then: callback => { snapshotCallback = snap => snap.exists() ? callback({ profile: snap.data() }) : snapshotError({ code: 'functions/not-found', details: { reason: 'trainer-not-found' } }); return { catch: callback => { snapshotError = error => callback(error || {}); } }; } }; },
    useRouter: () => ({ canGoBack: () => true, back: () => routes.push('back'), push: path => routes.push(path) }),
    useSafeAreaInsets: () => ({ top: 32, bottom: 20, left: 0, right: 0 }),
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    onAuthStateChanged: (_, callback) => { authCallback = callback; return () => {}; },
    onSnapshot: (path, callback, error) => { reads.push(path); snapshotCallback = callback; snapshotError = error; return () => {}; },
    doc: (_, ...parts) => parts.join('/'), auth, db: {},
    getTrainerProfile: input => summary.getTrainerProfile(input, date),
    getLocalImgAsset: value => value,
    StyleSheet: { create: value => value }, DoggyDexTheme: { colors: {} },
    ActivityIndicator: 'Spinner', Modal: 'Modal', Pressable: 'Button', ScrollView: 'Scroll', View: 'View', Image: 'Image',
    MaterialIcons: 'Icon', ThemedText: 'Text', ThemedView: 'View', TrainerRankImage: 'RankImage', ProfileCollectionCard: 'CollectionCard', RankArmoury: 'RankArmoury',
  });
  const render = () => { cursor = 0; return host.TrainerProfileScreen(); };
  assert(nodes(render()).some(n => n.type === 'Spinner'));
  cleanup = effect(); authCallback(auth.currentUser);
  return { render, reads, routes, auth, authCallback, cleanup,
    receive: value => snapshotCallback({ exists: () => Boolean(value), data: () => value }),
    fail: error => snapshotError(error),
  };
}
for (const uid of [undefined, 'other']) {
  const h = screen(uid);
  assert.deepEqual(h.reads, [uid ? 'public:' + uid : 'users/self'], 'Other trainers use the public allowlist; own profile stays live');
  h.receive({ ...data, firstDiscovery: { breedId: 'labrador_retriever', coatId: 'labrador_retriever__black' } });
  const imageButton = nodes(h.render()).find(n => n.props.accessibilityLabel?.startsWith('Enlarge Labrador'));
  assert(imageButton && !imageButton.props.disabled);
  imageButton.props.onPress();
  const viewer = nodes(h.render()).find(n => n.type === 'DiscoveryViewer');
  assert.equal(viewer.props.visible, true);
  assert(viewer.props.selectedImage.name.includes('Black'));
  viewer.props.onClose();
  assert.equal(nodes(h.render()).find(n => n.type === 'DiscoveryViewer').props.visible, false);
  h.receive(data);
  const tree = h.render();
  const xpBar = nodes(tree).find(n => n.props.accessibilityLabel === 'Current level XP');
  assert.equal(xpBar.props.accessibilityValue.now, 25);
  assert.equal(xpBar.props.accessibilityValue.max, 256);
  const collectionCard = nodes(tree).find(n => n.type === 'CollectionCard');
  assert.equal(collectionCard.props.userId, uid || 'self');
  assert.equal(collectionCard.props.readOnly, Boolean(uid));
  assert.deepEqual(nodes(tree).filter(n => typeof n.type === 'function' && n.type.name === 'Stat').map(n => n.props.label), ['Total XP', 'Levels Gained', 'High Score', 'Best Streak', 'Correct Answers', 'Quiz Accuracy']);
  const statValues = () => Object.fromEntries(nodes(h.render()).filter(n => typeof n.type === 'function' && n.type.name === 'Stat').map(n => [n.props.label, n.props.value]));
  h.receive({ ...data, quizStats: { correctAnswers: 2, trackedCorrectAnswers: 2, totalAnswers: 3 } });
  assert.equal(statValues()['Correct Answers'], 2);
  assert.equal(statValues()['Quiz Accuracy'], '67%', 'A live snapshot updates accuracy without restarting');
  h.receive({ ...data, quizStats: { correctAnswers: 3, trackedCorrectAnswers: 3, totalAnswers: 4 } });
  assert.equal(statValues()['Correct Answers'], 3);
  assert.equal(statValues()['Quiz Accuracy'], '75%');
  h.receive(data);
  assert(nodes(tree).some(n => n.type === 'RankImage' && n.props.rank === summary.getTrainerProfile(data, date).progress.rank));
  assert(nodes(tree).some(n => n.props.children.includes(uid ? 'JOURNEY' : 'YOUR JOURNEY')));
  assert(nodes(tree).some(n => n.props.children.includes('Bold, curious, and ready to explore.')));
  assert(nodes(tree).some(n => n.props.children.includes('Beagle')));
  assert(!JSON.stringify(tree).includes('private@example.com'));
  nodes(tree).find(n => n.props.accessibilityLabel === 'Go back').props.onPress();
  assert.deepEqual(h.routes, ['back']);
  h.fail(); assert(nodes(h.render()).some(n => n.props.children.includes('Try again')));
  if (uid) { h.fail({ code: 'functions/not-found' }); assert(nodes(h.render()).some(n => n.props.children.includes('Try again')), 'Missing backend must not claim the trainer was deleted'); }
  h.receive(null); assert(nodes(h.render()).some(n => n.props.children.includes('This trainer profile is no longer available.')));
  h.auth.currentUser = null; h.authCallback(null); h.receive(data);
  assert(nodes(h.render()).some(n => n.props.children.includes('Sign in to view trainer profiles.')), 'Late snapshots cannot restore another session');
  h.cleanup();
}
const invalid = screen('invalid/path');
assert.equal(invalid.reads.length, 0);
invalid.cleanup();

// Exercise each real navigation handler, including Home's signed-out fallback.
for (const [file, label] of [['app/account.jsx', 'View your trainer profile'], ['app/(tabs)/index.jsx', 'View your trainer profile and progress']]) {
  const source = fs.readFileSync(file, 'utf8');
  let handler;
  babel.transformSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
    JSXOpeningElement(path) {
      if (!path.node.attributes.some(a => a.name?.name === 'accessibilityLabel' && a.value?.value === label)) return;
      const expression = path.node.attributes.find(a => a.name?.name === 'onPress').value.expression;
      handler = source.slice(expression.start, expression.end);
    },
  } })] });
  assert(handler);
  const routes = [];
  const context = vm.createContext({ user: { uid: 'self' }, router: { push: route => routes.push(route) }, playTouchSound() {} });
  vm.runInContext(`(${handler})()`, context);
  assert.equal(routes[0], '/profile');
  if (file.includes('(tabs)')) { context.user = null; vm.runInContext(`(${handler})()`, context); assert.equal(routes[1], '/login'); }
}
const routes = [];
const rows = load('app/leaderboards.jsx', {
  memo: component => component,
  React: { createElement: element }, useRouter: () => ({ push: route => routes.push(route) }),
  getLevelProgress: progression.getLevelProgress, StyleSheet: { create: x => x }, DoggyDexTheme: { colors: {} },
  View: 'View', Pressable: 'Button', ThemedText: 'Text', auth: {}, useState: () => [null, () => {}], useEffect() {}, MaterialIcons: 'Icon',
});
rows.LeaderboardRow({ entry: { uid: 'other', username: 'Scout', rank: 2, value: 40 }, categoryKey: 'allTime' }).props.onPress();
for (const [level, title] of [[24, 'Unlicensed Barkitect'], [48, 'Director of Barketing']]) {
  const row = rows.LeaderboardRow({ entry: { uid: 'other', username: 'Scout', rank: 4, value: 40, totalXP: xpAt(level), trainerRank: 'outdated title' }, categoryKey: 'allTime' });
  assert(JSON.stringify(row).includes(title), 'Leaderboard derives the current title from preserved XP');
}
assert.equal(routes[0].pathname, '/profile'); assert.equal(routes[0].params.uid, 'other');
assert(!fs.readFileSync('app/account.jsx', 'utf8').includes('YOUR DOGGYDEX JOURNEY'));
console.log('Trainer profiles: real XP/rank calculations, weekly rollover, legacy defaults, display privacy, own/other accounts, loading/error/missing/sign-out states, Back and all three entry points passed.');
