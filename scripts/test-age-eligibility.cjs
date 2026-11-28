const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const ageSource = fs.readFileSync('lib/audience-session.js', 'utf8').replace(/export /g, '');
const age = vm.createContext({ Date });
vm.runInContext(ageSource, age);
const today = new Date(2026, 10, 24, 12);
for (const [date, expected] of [
  [{ year: '2013', month: '11', day: '24' }, 'teen'],
  [{ year: '2013', month: '11', day: '25' }, 'under13'],
  [{ year: '2008', month: '11', day: '24' }, 'adult'],
  [{ year: '2008', month: '11', day: '25' }, 'teen'],
  [{ year: '2012', month: '2', day: '29' }, 'teen'],
  [{ year: '2013', month: '2', day: '29' }, null],
  [{ year: '2027', month: '1', day: '1' }, null],
  [{ year: '', month: '11', day: '24' }, null],
  [{ year: '2000', month: '13', day: '1' }, null],
]) assert.equal(age.classifyBirthDate(date, today), expected);
assert.equal(age.canRequestAudienceAds(), false);
age.setAudience('teen'); assert.equal(age.canRequestAudienceAds(), false);
age.setAudience('adult'); assert.equal(age.canRequestAudienceAds(), true);

const component = fs.readFileSync('components/age-eligibility-gate.jsx', 'utf8');
const code = babel.transformSync(component, { configFile: false, babelrc: false, plugins: [
  '@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } }),
] }).code;
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.children || []).flat(Infinity).flatMap(nodes)];
function harness(initial = 'ask', fail = false) {
  let states = [], cursor = 0, status = initial;
  const requests = [], focused = [];
  const context = vm.createContext({
    React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children }), Fragment: 'Fragment' },
    useState: initial => { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v; }]; },
    useRef: initial => { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
    refreshAccountAge: async () => { status = 'ask'; }, logoutUserSession: async () => {},
    retryAccountAgeEntry: () => { status = 'ask'; },
    verifyAccountAge: async date => { requests.push(date); if (fail) throw Error('offline'); status = age.classifyBirthDate(date, today) === 'under13' ? 'blocked' : 'ready'; },
    classifyBirthDate: date => age.classifyBirthDate(date, today),
    Platform: { OS: 'web' }, StyleSheet: { create: v => v }, require: () => 'local-image',
    ActivityIndicator: 'Spinner', ImageBackground: 'Background', KeyboardAvoidingView: 'Keyboard', Pressable: 'Button', ScrollView: 'Scroll', SafeAreaView: 'SafeArea', Text: 'Text', TextInput: 'Input', View: 'View',
  });
  vm.runInContext(code, context);
  const render = () => {
    cursor = 0;
    const tree = context.AgeEligibilityGate({ status });
    for (const input of nodes(tree).filter(n => n.type === 'Input')) input.props.ref({ focus: () => focused.push(input.props.accessibilityLabel) });
    return tree;
  };
  return { render, requests, focused,
    field: label => nodes(render()).find(n => n.type === 'Input' && n.props.accessibilityLabel === label).props,
    enter: date => { for (const field of nodes(render()).filter(n => n.type === 'Input')) field.props.onChangeText(date[field.props.accessibilityLabel.toLowerCase()]); },
    submit: () => nodes(render()).find(n => n.type === 'Button').props.onPress(),
    get status() { return status; },
  };
}
(async () => {
  const typing = harness();
  for (const label of ['Month', 'Day', 'Year']) {
    assert.equal(typing.field(label).value, '', 'No DOB defaults');
    assert.equal(typing.field(label).keyboardType, 'number-pad');
  }
  typing.field('Month').onChangeText('0'); assert.deepEqual(typing.focused, []);
  typing.field('Month').onChangeText('03'); assert.deepEqual(typing.focused, ['Day']);
  typing.field('Day').onChangeText('12'); assert.deepEqual(typing.focused, ['Day', 'Year']);
  typing.field('Year').onKeyPress({ nativeEvent: { key: 'Backspace' } });
  assert.equal(typing.focused.at(-1), 'Day', 'Backspace on an empty field returns to the previous field');
  const beforeCorrection = typing.focused.length;
  typing.field('Month').onChangeText('04');
  assert.equal(typing.focused.length, beforeCorrection, 'Replacing a complete field does not steal focus');
  typing.field('Year').onChangeText('2a000');
  assert.equal(typing.field('Year').value, '2000');
  assert.equal(typing.focused.length, beforeCorrection, 'Completing Year does not submit automatically');
  assert.equal(typing.requests.length, 0);
  const incomplete = harness(); await incomplete.submit();
  assert.equal(incomplete.requests.length, 0);
  assert(JSON.stringify(incomplete.render()).includes('four-digit year'));
  assert.equal(incomplete.focused.at(-1), 'Month');
  incomplete.field('Month').onChangeText('01');
  assert(!JSON.stringify(incomplete.render()).includes('four-digit year'), 'Editing clears a stale validation error');
  const future = harness(); future.enter({ month: '01', day: '01', year: '2099' }); await future.submit();
  assert.equal(future.requests.length, 0);
  assert(JSON.stringify(future.render()).includes('cannot be in the future'));
  const shortYear = harness(); shortYear.enter({ month: '01', day: '01', year: '20' }); await shortYear.submit();
  assert.equal(shortYear.requests.length, 0);
  assert.equal(shortYear.focused.at(-1), 'Year');
  const denied = harness();
  denied.enter({ year: '2015', month: '1', day: '1' }); await denied.submit();
  assert(JSON.stringify(denied.render()).includes('Unable to continue'));
  assert(!nodes(denied.render()).some(n => n.type === 'Input'));
  denied.submit(); assert.equal(denied.status, 'ask', 'Reopening the form is synchronous');
  const broken = harness('ask', true);
  broken.enter({ year: '2000', month: '1', day: '1' }); await broken.submit();
  assert(JSON.stringify(broken.render()).includes('Check your connection'));
  assert(nodes(broken.render()).filter(n => n.type === 'Input').every(n => n.props.value === ''), 'Clear DOB after submission');
  const invalid = harness(); invalid.enter({ year: '2013', month: '2', day: '29' }); await invalid.submit();
  assert.equal(invalid.requests.length, 0);
  assert(JSON.stringify(invalid.render()).includes('Enter a valid date'));
  const allowed = harness(); allowed.enter({ year: '2000', month: '1', day: '1' }); await allowed.submit();
  assert.equal(allowed.status, 'ready');
  assert(!/AsyncStorage|DENIED_KEY|RETRY_DELAY/.test(component));
  for (const file of ['app/_layout.jsx', 'app/_layout.web.jsx']) {
    const root = fs.readFileSync(file, 'utf8');
    assert(root.includes('<AccountAccessGate>{() => {'));
    assert(!/^import .*eligible-root-layout/m.test(root), 'Gameplay layout remains lazy');
  }
  const web = vm.createContext({ require: () => { throw new Error('Web must not import an ad SDK'); } });
  vm.runInContext(fs.readFileSync('lib/interstitial-ads.web.js', 'utf8').replace(/export /g, ''), web);
  await web.initializeAdConsent(); await web.prepareInterstitial(); await web.recordCompletedQuiz('run');
  assert.equal(web.getAdConsentState().required, false);
  assert.equal(await web.showAdPrivacyOptions(), false);
  console.log('PASS: DOB validation, server submission, cleared inputs, denial, retry, errors and lazy protected layout');
})().catch(error => { console.error(error); process.exitCode = 1; });
