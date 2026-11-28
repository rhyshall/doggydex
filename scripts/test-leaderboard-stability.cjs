const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const source = fs.readFileSync('app/leaderboards.jsx', 'utf8');
const { code } = require('@babel/core').transformSync(source, {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportDefaultDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
let listProps, authChanged, loads = 0, subscriptions = 0, unsubscriptions = 0, imageMounts = 0, imageUnmounts = 0, listRenders = 0;
const me = { uid: 'player', username: 'Bandit', photoURL: 'photo.jpg', rank: 1, totalXP: 200, value: 10 };
const block = ({ children, onPress, accessibilityLabel, ...props }) => React.createElement('div', {
  onClick: onPress, 'aria-label': accessibilityLabel, 'aria-hidden': props['aria-hidden'],
}, children);
const context = vm.createContext({
  React, ...React, console,
  auth: { currentUser: { uid: 'player' } }, db: {}, doc: () => ({}),
  onAuthStateChanged: (_, next) => { authChanged = next; next({ uid: 'player' }); return () => {}; },
  onSnapshot: (_, next) => { subscriptions++; next({ data: () => ({ username: 'Bandit', photoURL: 'photo.jpg' }) }); return () => { unsubscriptions++; }; },
  loadPublicTrainer: async () => ({ profile: {} }), resolveProfilePhotoURL: profile => profile.photoURL,
  useRouter: () => ({ back() {}, replace() {}, push() {} }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 34 }),
  getLevelProgress: () => ({ level: 2, rank: 'Puppy Trainer' }),
  LEADERBOARD_CATEGORIES: Object.fromEntries(['weekly', 'allTime', 'xp', 'streak'].map(key => [key, { label: key }])),
  loadLeaderboard: async () => { loads++; return { entries: [me], currentUser: me }; },
  View: block, Pressable: block, ThemedText: block, ThemedView: block,
  ActivityIndicator: () => React.createElement('span', null, 'loading'), MaterialIcons: () => null,
  Image: () => { React.useEffect(() => { imageMounts++; return () => { imageUnmounts++; }; }, []); return React.createElement('span', null, 'photo'); },
  FlatList: props => {
    listProps = props; listRenders++;
    return React.createElement('div', null, props.ListHeaderComponent,
      props.data.map(item => React.createElement(React.Fragment, { key: props.keyExtractor(item) }, props.renderItem({ item }))));
  },
  DoggyDexTheme: { colors: {}, shadow: {} }, StyleSheet: { create: styles => styles },
});
vm.runInContext(code, context);
const Screen = vm.runInContext('StableLeaderboardsScreen', context);
const root = createRoot(document.getElementById('root'));
(async () => {
  await React.act(async () => root.render(React.createElement(Screen)));
  assert.equal(loads, 1);
  const initialSubscriptions = subscriptions, initialImages = imageMounts;
  assert.equal(initialImages, 2, 'List and pinned rank avatars are mounted');
  assert(document.querySelector('[aria-hidden="true"]'), 'Pinned rank must not flash before initial list measurement');
  await React.act(async () => listProps.onViewableItemsChanged({ viewableItems: [] }));
  assert(document.querySelector('[aria-hidden="true"]'), 'An empty loading measurement cannot reveal the pinned rank');
  for (let i = 0; i < 6; i++) {
    await React.act(async () => listProps.onViewableItemsChanged({ viewableItems: i % 2 ? [] : [{ item: me }] }));
    assert.equal(imageMounts, initialImages, 'Visibility changes never remount the pinned avatar');
    assert.equal(imageUnmounts, 0);
    assert.equal(subscriptions, initialSubscriptions, 'Visibility changes never recreate identity listeners');
    assert.equal(unsubscriptions, 0);
    assert.equal(loads, 1, 'Router identities and visibility updates never reload rankings');
    assert.equal(Boolean(document.querySelector('[aria-hidden="true"]')), i % 2 === 0, 'Pinned rank appears only when the measured list no longer shows the player');
  }
  const rendersBeforeIdle = listRenders;
  for (let i = 0; i < 20; i++) await React.act(async () => listProps.onViewableItemsChanged({ viewableItems: [] }));
  assert.equal(listRenders, rendersBeforeIdle, 'Repeated idle visibility reports do not rerender the list');
  await React.act(async () => authChanged({ uid: 'player', refreshed: true }));
  assert.equal(loads, 1, 'Same-user auth refresh does not restart loading');
  await React.act(async () => listProps.onViewableItemsChanged({ viewableItems: [{ item: me }] }));
  assert(document.querySelector('[aria-hidden="true"]'), 'Duplicate pinned row is inaccessible while the list row is visible');
  const tabs = [...document.querySelectorAll('div')].filter(node => node.childElementCount === 0);
  await React.act(async () => tabs.find(node => node.textContent === 'xp').click());
  assert.equal(loads, 2, 'Changing categories still loads the requested ranking');
  assert(document.querySelector('[aria-hidden="true"]'), 'Category changes reset visibility to unknown instead of flashing the pinned rank');
  context.loadLeaderboard = async () => ({ entries: [], currentUser: { ...me, rank: 60 } });
  const streakTab = [...document.querySelectorAll('div')].find(node => node.childElementCount === 0 && node.textContent === 'streak');
  await React.act(async () => streakTab.click());
  assert(!document.querySelector('[aria-hidden="true"]'), 'A player outside the list sees their pinned rank without waiting for list measurement');
  await React.act(async () => root.unmount());
  assert.equal(unsubscriptions, subscriptions);
  assert.equal(imageUnmounts, imageMounts);
  console.log('PASS: stable pinned row/avatar/listeners, idle render suppression, same-user refresh, category loading, accessibility and cleanup.');
})().catch(error => { console.error(error); process.exitCode = 1; });
