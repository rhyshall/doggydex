const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { JSDOM } = require('jsdom');
const { createRoot } = require('react-dom/client');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
const routes = [];
const router = { push: route => routes.push(['push', route]), replace: route => routes.push(['replace', route]), back: () => routes.push(['back']), canGoBack: () => true };
const quiz = fs.readFileSync('app/quiz.js', 'utf8');
let pending = [], finishCheck;
const context = vm.createContext({
  useRef: current => ({ current }), useCallback: fn => fn,
  authState: { user: { uid: 'player' } }, quizRunId: 'run', isQuizFocused: true, lives: 3, showGameOver: false,
  auth: { currentUser: { uid: 'player' } }, router,
  reconcileEndgameMilestones: async () => pending,
});
vm.runInContext(quiz.slice(quiz.indexOf('  const completionContext ='), quiz.indexOf('  const presentStarterBonus =')), context);
const receipt = { operation: { runId: 'run' } };
const check = vm.runInContext('presentCollectionCompletion', context);
const root = createRoot(document.getElementById('root'));
(async () => {
  await check(receipt); assert.equal(routes.length, 0, 'Incomplete collection does not interrupt play');
  pending = ['doggydexComplete'];
  await check(receipt);
  assert.equal(routes[0][0], 'push', 'Keep the existing quiz mounted');
  assert.equal(routes[0][1].params.resumeQuiz, '1');
  context.reconcileEndgameMilestones = () => new Promise(resolve => { finishCheck = resolve; });
  const staleCheck = check(receipt);
  vm.runInContext('completionContext.current.focused = false', context);
  finishCheck(['doggydexComplete']); await staleCheck;
  assert.equal(routes.length, 1, 'A late check cannot navigate over a screen the user already left');

  const { code } = require('@babel/core').transformSync(fs.readFileSync('app/endgame.jsx', 'utf8'), {
    configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); }, ExportDefaultDeclaration(p) { p.replaceWith(p.node.declaration); },
    } })],
  });
  let claims = 0;
  const routeContext = vm.createContext({ React, ...React, router,
    SplashTransition: () => React.createElement('div', null, 'Preparing your celebration'),
    useRouter: () => router, useLocalSearchParams: () => ({ resumeQuiz: '1' }), useIsFocused: () => true,
    useReducedMotion: () => true, auth: context.auth,
    claimNextEndgameCelebration: async () => { claims++; return { kind: 'doggydexComplete' }; },
    DoggyDexCompleteCelebration: ({ onContinueQuiz }) => React.createElement('button', { onClick: onContinueQuiz }, 'Continue Quiz'),
    UltimateDogMasterCelebration: () => null,
    View: ({ children }) => React.createElement('div', null, children), ActivityIndicator: () => null,
    BackHandler: { addEventListener: () => ({ remove() {} }) }, DoggyDexTheme: { colors: {} }, StyleSheet: { create: styles => styles },
  });
  vm.runInContext(code, routeContext);
  await React.act(async () => root.render(React.createElement(routeContext.ClaimedCelebration, { uid: 'player' })));
  assert.equal(claims, 1);
  await React.act(async () => { document.querySelector('button').click(); document.querySelector('button').click(); });
  assert.equal(routes.at(-1)[0], 'back');
  assert.equal(routes.filter(route => route[0] === 'back').length, 1, 'Rapid taps resume once without creating a new quiz');
  await React.act(async () => root.unmount());
  console.log('PASS: immediate confirmed completion handoff, no premature/stale navigation, once-only claim and same-run quiz continuation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
