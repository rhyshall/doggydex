const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
(async () => {
  const { StackRouter } = await import('@react-navigation/routers');
  const router = StackRouter({});
  const options = { routeNames: ['login', 'signup', 'verify-email', 'username-setup', '(tabs)'], routeParamList: {}, routeGetIdList: {} };
  const before = router.getInitialState(options);
  const after = router.getInitialState({ ...options, routeNames: ['verify-email'] });
  const stale = { type: 'REPLACE', target: before.key, payload: { name: 'verify-email' } };
  assert.notEqual(stale.target, after.key, 'Auth account gate remount invalidates previously queued navigator targets');
  assert.equal(router.getStateForAction(after, { type: 'REPLACE', payload: { name: 'username-setup' } }, options), null, 'Destination cannot be handled before auth guard registers it');
  for (const file of ['components/eligible-root-layout.jsx', 'components/eligible-root-layout.web.jsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert(source.includes('<Stack.Protected guard={!verificationRequired}>'));
    assert(source.indexOf('name="verify-email"') > source.indexOf('</Stack.Protected>'), 'Verification remains available when protected routes are removed');
  }
  for (const file of ['components/auth-gate-screen.jsx', 'components/username-setup-screen.jsx', 'app/(tabs)/index.jsx', 'app/doggydex.jsx', 'app/quiz.js']) {
    assert(!fs.readFileSync(file, 'utf8').includes("router.replace('/verify-email')"), 'No competing verification redirect: ' + file);
  }
  const source = fs.readFileSync('app/verify-email.jsx', 'utf8'); let effect;
  babel.transformSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
    CallExpression(path) {
      if (path.node.callee.name !== 'useEffect') return;
      const fn = path.node.arguments[0], text = source.slice(fn.start, fn.end);
      if (text.includes('routeNames.includes')) effect = text;
    },
  } })] });
  const routes = [], ctx = vm.createContext({ destination: { uid: 'player', name: 'username-setup', href: '/username-setup' }, auth: { currentUser: { uid: 'player' } }, navigatingRef: { current: false }, routeNames: ['verify-email'], router: { replace: href => routes.push(href) } });
  const run = () => vm.runInContext('(' + effect + ')()', ctx);
  run(); assert.equal(routes.length, 0);
  ctx.routeNames = options.routeNames; run(); run(); assert.deepEqual(routes, ['/username-setup'], 'Verified destination is dispatched once after registration');
  ctx.navigatingRef.current = false; ctx.auth.currentUser = { uid: 'another' }; run(); assert.equal(routes.length, 1, 'Stale account cannot redirect');
  ctx.auth.currentUser = null; ctx.destination = { uid: undefined, name: 'login', href: '/login' }; ctx.routeNames = ['verify-email']; run(); assert.equal(routes.length, 1);
  ctx.routeNames = options.routeNames; run(); assert.equal(routes.at(-1), '/login', 'Account switch waits for login registration');
  console.log('PASS: reproduced stale navigator target and unavailable destination, route registration, single-owner verification entry, deferred verified/login exits and account isolation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
