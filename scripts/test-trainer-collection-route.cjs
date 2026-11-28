const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const element = (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } });
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.props?.children || []).flatMap(nodes)];
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false, plugins: [
    '@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); }, ExportDefaultDeclaration(p) { p.replaceWith(p.node.declaration); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
    } }),
  ] });
  const context = vm.createContext({ React: { createElement: element }, StyleSheet: { create: value => value }, DoggyDexTheme: { colors: {} },
    useSafeAreaInsets: () => ({ top: 30, bottom: 20, left: 0, right: 0 }), View: 'View', Pressable: 'Button', ThemedView: 'Screen', ThemedText: 'Text', ...bindings });
  vm.runInContext(code, context);
  return context;
}
const routes = [], auth = { currentUser: { uid: 'self' } };
let collection, retries = 0, canGoBack = true;
const route = load('app/trainer-collection.jsx', {
  auth, useRouter: () => ({ canGoBack: () => canGoBack, back: () => routes.push('back'), replace: path => routes.push(path), push: path => routes.push(path) }),
  useProfileCollection: uid => { assert.equal(uid, 'other'); return collection; },
  DoggyDexScreen: 'Dex', DoggyDexNavigation: 'Navigation', ActivityIndicator: 'Spinner', Redirect: 'Redirect',
});
function render() { return route.TrainerCollection({ target: 'other', name: 'Bandit', retry: () => retries++ }); }
collection = { loading: true };
let tree = render();
assert.equal(tree.props.style.backgroundColor, 'transparent');
const nav = nodes(tree).find(n => n.type === 'Navigation');
assert.equal(nav.props.title, "Bandit's DoggyDex");
nav.props.onBack(); assert.equal(routes.at(-1), 'back');
assert(nodes(tree).some(n => n.type === 'Spinner'));
assert(!nodes(tree).some(n => n.type === 'Button'), 'Loading screen has no oversized text Back button');
collection = { loading: false, error: true, message: 'Check your connection.' };
tree = render(); assert(!nodes(tree).some(n => n.type === 'Spinner'));
assert(JSON.stringify(tree).includes('Check your connection.'));
nodes(tree).find(n => n.type === 'Button').props.onPress(); assert.equal(retries, 1);
canGoBack = false; nodes(tree).find(n => n.type === 'Navigation').props.onBack();
assert.equal(routes.at(-1).pathname, '/profile'); assert.equal(routes.at(-1).params.uid, 'other');
for (const records of [{}, { beagle: { discovered: true, unlockedCoats: ['beagle__black_tan_white'] } }]) {
  collection = { loading: false, profile: { username: 'Bandit' }, records, userId: 'other' };
  tree = render(); assert.equal(tree.type, 'Dex'); assert.equal(tree.props.publicCollection, collection, 'Empty and partial collections reuse the full Dex');
}
auth.currentUser = { uid: 'other' }; tree = render(); assert.equal(tree.type, 'Redirect'); assert.equal(tree.props.href, '/doggydex');
const header = load('components/doggydex-navigation.jsx', { BlurView: 'Blur', MaterialIcons: 'Icon', DoggyDexHeader: 'Logo' });
const headerTree = header.DoggyDexNavigation({ title: "Bandit's DoggyDex", onBack() {}, backLabel: 'Back to trainer profile' });
assert(nodes(headerTree).some(n => n.type === 'Icon' && n.props.name === 'chevron-left'));
assert(nodes(headerTree).some(n => n.props.accessibilityLabel === 'Back to trainer profile'));
assert(nodes(headerTree).some(n => n.props.accessibilityRole === 'header' && n.props.children.includes("Bandit's DoggyDex")));
assert(nodes(header.DoggyDexNavigation({ onBack() {} })).some(n => n.type === 'Logo'), 'Owner header keeps its existing logo');
console.log('PASS: shared header, transparent loading/error shell, Retry, profile back navigation, target/empty Dex handoff and owner routing');
