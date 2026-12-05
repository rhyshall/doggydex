const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { JSDOM } = require('jsdom');
const { mapQuizCatalog } = require('../lib/quiz-scheduling');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const h = React.createElement;

async function main() {
  const input = Array.from({ length: 750 }, (_, i) => i);
  let converted = 0, convertedAtYield;
  const work = mapQuizCatalog(input, value => { converted++; return value * 2; });
  assert.equal(converted, 32, 'Cold-start conversion cannot monopolize the thread for the whole catalog');
  setTimeout(() => { convertedAtYield = converted; }, 0);
  assert.deepEqual(await work, input.map(value => value * 2));
  assert(convertedAtYield < input.length, 'Other JS tasks run before conversion finishes');
  let cancelled = false;
  const abandoned = mapQuizCatalog(input, value => value, () => cancelled);
  cancelled = true;
  assert.deepEqual(await abandoned, [], 'Leaving during startup cancels remaining batches');

  let frame, idle, prepared = 0;
  const scheduling = vm.createContext({ module: { exports: {} }, setTimeout, clearTimeout,
    requestAnimationFrame: fn => { frame = fn; return 1; }, cancelAnimationFrame() {},
    requestIdleCallback: fn => { idle = fn; return 2; }, cancelIdleCallback() {},
  });
  vm.runInContext(fs.readFileSync('lib/quiz-scheduling.js', 'utf8'), scheduling);
  const schedule = scheduling.module.exports.scheduleQuizPreparation;
  let cancel = schedule(() => prepared++);
  assert.equal(prepared, 0); frame(); assert.equal(prepared, 0); idle(); assert.equal(prepared, 1);
  cancel = schedule(() => prepared++); frame(); cancel(); idle(); assert.equal(prepared, 1);
  cancel = schedule(() => prepared++); cancel(); frame(); assert.equal(prepared, 1);

  let renders = 0, lastProps;
  const source = fs.readFileSync('app/quiz.js', 'utf8');
  const imageSource = source.slice(source.indexOf('function getQuizImageSource('), source.indexOf('function QuestionPhotoRetry'));
  const c = vm.createContext({ React, ...React, quizStyles: { image: {} },
    Image: props => { renders++; lastProps = props; return h('img', { alt: '' }); },
  });
  vm.runInContext(babel.transformSync(imageSource, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'] }).code, c);
  const Photo = vm.runInContext('QuizAnswerImage', c);
  const choices = Array.from({ length: 4 }, (_, id) => ({ id, uri: `photo-${id}`, images: [`photo-${id}`, `retry-${id}`] }));
  const errors = [], onError = (...args) => errors.push(args);
  const root = createRoot(document.getElementById('root'));
  const render = (tick, wrong = false, attempt = 0) => React.act(async () => root.render(h('div', null,
    h('span', null, tick), ...choices.map((choice, slot) => h(Photo, { key: slot, choice, onError, wrong: wrong && choice.id === 3, attempt: choice.id === 3 ? attempt : 0 })),
  )));
  await render(30);
  for (let tick = 29; tick >= 0; tick--) await render(tick);
  assert.equal(renders, 4, 'Thirty clock updates do not rerender any photo');
  await render(0, true); assert.equal(renders, 5); assert.equal(lastProps.blurRadius, 7);
  await render(0, true, 1); assert.equal(renders, 6); assert.equal(lastProps.source.uri, 'retry-3');
  lastProps.onError({ error: 'decode' }); assert.equal(errors[0][0], choices[3]); assert.equal(errors[0][1], 1);
  const imageHosts = [...document.querySelectorAll('img')];
  choices.splice(0, 4, ...choices.map((choice, slot) => ({ id: `next-${slot}`, preloadedSource: { decoded: slot } })));
  await render(30);
  assert.equal(renders, 10, 'Each slot receives its next decoded photo exactly once');
  assert.deepEqual([...document.querySelectorAll('img')], imageHosts, 'Question swaps preserve all four image hosts');
  assert.equal(lastProps.source, choices[3].preloadedSource);
  assert.equal((source.match(/key=\{idx\}/g) || []).length >= 2, true, 'Native and web grids preserve slot identity');
  await React.act(async () => root.unmount());

  let callback, updates = 0, initialized = 0, cleanup;
  const onboarding = vm.createContext({
    useState: () => [null, () => updates++], useEffect: fn => { cleanup = fn(); },
    db: {}, doc() {}, onSnapshot: (_, cb) => { callback = cb; return () => {}; },
    initializeUserOnboarding: async () => { initialized++; }, console,
  });
  vm.runInContext(fs.readFileSync('hooks/use-user-onboarding.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function', 'function'), onboarding);
  onboarding.useUserOnboarding({ uid: 'a' });
  for (let totalXP = 0; totalXP < 30; totalXP++) callback({ data: () => ({ totalXP, onboarding: { hasSeenXpTutorial: true } }) });
  assert.equal(updates, 2, 'Reset and initial onboarding only; XP writes do not rerender gameplay');
  assert.equal(initialized, 0, 'Established players do not make a redundant initialization read');
  callback({ data: () => ({ onboarding: { hasSeenXpTutorial: false } }) }); assert.equal(updates, 3);
  cleanup(); callback({ data: () => ({ onboarding: {} }) }); assert.equal(updates, 3);
  onboarding.useUserOnboarding({ uid: 'b' });
  callback({ metadata: { fromCache: true }, data: () => undefined });
  callback({ metadata: { fromCache: false }, data: () => undefined });
  assert.equal(initialized, 1, 'Missing onboarding initializes once, using the server-reading initializer');
  cleanup();
  console.log('PASS: 750 catalog rows yield in batches; prefetch deferral/cancellation; 30 clock ticks = 4 photo renders; blur/retry preserved; onboarding ignores XP-only updates.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
