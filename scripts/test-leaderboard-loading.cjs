const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { code } = require('@babel/core').transformSync(fs.readFileSync('lib/leaderboard-store.js', 'utf8'), {
  configFile: false, babelrc: false, plugins: [() => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
let eligible = true, docs = [], own = null, failure = null, queries = [];
const snap = (id, data) => ({ id, data: () => data, exists: () => Boolean(data) });
const context = vm.createContext({
  getLoadedTrainerProfile: () => ({ leaderboardEligible: eligible }),
  ...require('../lib/trainer-path-rules'),
  db: {}, Date, resolveProfilePhotoURL: () => null,
  doc: (_, collection, id) => ({ collection, id }), collection: (_, name) => name,
  documentId: () => '__name__', where: (...args) => ['where', ...args],
  orderBy: (...args) => ['orderBy', ...args], limit: value => ['limit', value],
  query: (collection, ...constraints) => ({ collection, constraints }),
  getDoc: async ref => { assert.notEqual(ref.collection, 'users', 'Reuse the shared profile instead of fetching it again'); return snap(ref.id, own); },
  getDocs: async q => { queries.push(q); if (failure) throw failure; return { docs }; },
  getCountFromServer: async q => { queries.push(q); return { data: () => ({ count: 60 }) }; },
});
vm.runInContext(code, context);
async function main() {
  for (const category of ['weekly', 'allTime', 'xp', 'streak']) {
    const result = await context.loadLeaderboard(category, 'player');
    assert.equal(result.entries.length, 0, 'Empty collection is a successful result');
    assert.equal(result.currentUser, null);
  }
  eligible = false;
  const before = queries.length;
  await assert.rejects(context.loadLeaderboard('weekly', 'player'), /unlock/);
  assert.equal(queries.length, before, 'Locked players cannot query rankings');
  eligible = true;
  docs = [snap('first', { username: 'First', highScore: 100 }), snap('player', { username: 'Player', highScore: 90 })];
  let result = await context.loadLeaderboard('allTime', 'player');
  assert.equal(result.currentUser.rank, 2);
  assert.equal(result.currentUserIsVisible, true);
  docs = []; own = { username: 'Player', weeklyScoreWeek: context.getUtcWeekKey(), weeklyHighScore: 20 };
  result = await context.loadLeaderboard('weekly', 'player');
  assert.equal(result.currentUser.rank, 61);
  const rankQuery = queries.at(-1);
  assert(rankQuery.constraints.some(c => c[0] === 'orderBy' && c[1] === '__name__' && c[2] === 'asc'));
  assert(rankQuery.constraints.some(c => c[0] === 'where' && c[1] === 'weeklyScoreWeek'));
  own.weeklyScoreWeek = '2020-01-06';
  result = await context.loadLeaderboard('weekly', 'player');
  assert.equal(result.currentUser.rank, null, 'Old weekly results have no current rank');
  failure = Object.assign(new Error('Permission denied'), { code: 'permission-denied' });
  await assert.rejects(context.loadLeaderboard('weekly', 'player'), e => e === failure, 'Real failures must reach the error UI');
  console.log('Leaderboard empty states, eligibility, ranking, weekly rollover, index ordering and genuine failures passed.');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
