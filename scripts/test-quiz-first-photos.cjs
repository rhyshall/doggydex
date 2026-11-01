const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const end = source.indexOf('    const { choices, targetIndex } = activeQuestion');
const start = source.lastIndexOf('    useEffect(() => {', end);
const effect = source.slice(start, end);
async function run(cancel = false, fail = false) {
  let resolve, reject, cleanup, committed, notice;
  const pending = new Promise((yes, no) => { resolve = yes; reject = no; });
  const recentBreedsRef = { current: [] };
  const question = { choices: [{}, {}, {}, {}], targetIndex: 1, targetBreed: 'Kai Ken' };
  vm.runInNewContext(effect, {
    useEffect: fn => { cleanup = fn(); }, activeQuestion: { choices: [] },
    storageVariantMap: { a: [], b: [], c: [], d: [] }, MIN_BREEDS_PER_QUESTION: 4,
    buildQuestion: options => { assert.equal(options.commitRecent, false); return question; },
    preloadQuestionImages: first => { assert.equal(first, question); return pending; },
    setActiveQuestion: value => { committed = value; }, recentBreedsRef,
    setLocalQuizNotice: value => { notice = value; },
  });
  assert.equal(committed, undefined, 'Do not show a partially decoded first question');
  if (cancel) cleanup();
  if (fail) reject(Error('decode failed')); else resolve(question);
  await new Promise(setImmediate);
  assert.equal(committed, cancel || fail ? undefined : question);
  assert.equal(recentBreedsRef.current.length, cancel || fail ? 0 : 1);
  assert.equal(Boolean(notice), fail && !cancel);
}
(async () => {
  await run(); await run(true); await run(false, true); await run(true, true);
  console.log('PASS: first photos decode before presentation; cancellation and failed loads do not publish a question.');
})().catch(error => { console.error(error); process.exitCode = 1; });
