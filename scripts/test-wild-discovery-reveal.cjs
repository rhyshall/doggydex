const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let state = null;
let dependency;
let cleanup;
let now = 0;
let nextId = 0;
const timers = new Map();
const context = vm.createContext({
  useState: () => [state, value => { state = value; }],
  useEffect: (effect, deps) => {
    const key = JSON.stringify(deps);
    if (key === dependency) return;
    cleanup?.(); dependency = key; cleanup = effect();
  },
  setTimeout: (fn, delay) => { timers.set(++nextId, { fn, at: now + delay }); return nextId; },
  clearTimeout: id => timers.delete(id),
});
vm.runInContext(fs.readFileSync('hooks/use-wild-discovery-reveal.js', 'utf8')
  .replace(/^import .*;\r?\n/m, '').replaceAll('export ', ''), context);
function tick(ms) {
  now += ms;
  for (const [id, timer] of timers) if (timer.at <= now) { timers.delete(id); timer.fn(); }
}
for (const round of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
  const key = `player-${round}-1`;
  const pacing = context.getDiscoveryPacing(round);
  assert(pacing.revealDelay > pacing.flipDuration, 'Chosen flip completes before the other two start');
  const render = () => context.useWildDiscoveryReveal(key, pacing);
  context.useWildDiscoveryReveal(null);
  assert(!render().revealAll);
  assert(!render().showReward);
  tick(pacing.revealDelay - 1); assert(!render().revealAll);
  tick(1); assert(render().revealAll); assert(!render().showReward);
  tick(pacing.rewardDelay - pacing.revealDelay - 1); assert(!render().showReward);
  tick(1); assert(render().showReward);
  assert(pacing.rewardDelay >= pacing.revealDelay + pacing.flipDuration);
  if (round >= 2) assert.equal(pacing.rewardDelay, pacing.revealDelay + pacing.flipDuration, 'No hold after later flips');
}
assert(context.getDiscoveryPacing(0).rewardDelay > context.getDiscoveryPacing(1).rewardDelay);
assert(context.getDiscoveryPacing(1).rewardDelay > context.getDiscoveryPacing(2).rewardDelay);
assert(context.getDiscoveryPacing(6).rewardDelay < context.getDiscoveryPacing(2).rewardDelay, 'Wild rounds accelerate again');
const reduced = context.useWildDiscoveryReveal('reduced', context.getDiscoveryPacing(0, true));
assert(reduced.revealAll && reduced.showReward, 'Reduced motion has no artificial wait');
assert.equal(timers.size, 0);
assert(context.useWildDiscoveryReveal(null).showReward);
context.useWildDiscoveryReveal('interrupted');
assert.equal(timers.size, 2);
context.useWildDiscoveryReveal(null);
assert.equal(timers.size, 0, 'Leaving reveal cancels both timers');
context.useWildDiscoveryReveal('unmounted');
cleanup();
assert.equal(timers.size, 0, 'Unmount cancels both timers');
console.log('Discovery pacing passed: nine rounds, progressively faster handoffs, reduced motion, navigation and cleanup.');
