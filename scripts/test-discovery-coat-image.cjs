const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/quiz-sync-presentation.js', 'utf8').replace(/export /g, ''), context);
const variants = { Husky: [
  { id: 1, coatDisplayName: 'Black & White', uri: 'default.jpg' },
  { id: 2, coatDisplayName: 'Agouti', uri: 'agouti.jpg' },
] };
const receipt = { operation: { id: 'answer-1', answer: { breedId: 'husky', breedName: 'Husky', answeredCoatId: '2' } },
  reward: { isNewBreed: true, newlyUnlockedCoats: ['1'] } };
for (const didCompleteBreed of [false, true]) {
  const [event] = context.confirmedQuizEvents({ ...receipt, reward: { ...receipt.reward, didCompleteBreed } }, variants);
  assert.equal(event.imageSource, 'default.jpg', 'New breed shows the coat actually awarded, including older server receipts');
  assert.equal(String(event.coatId), '1', 'Image and awarded coat identity agree');
  assert.equal(event.id, 'answer-1:0');
  assert.equal(event.coatName, 'Black & White', 'Secondary coat name matches the awarded image, not the answered coat');
}
const [coat] = context.confirmedQuizEvents({ ...receipt, reward: { isNewBreed: false, newlyUnlockedCoats: ['1'] } }, variants);
assert.equal(coat.imageSource, 'default.jpg', 'Coat-only rewards still show the awarded coat');
assert.equal(coat.name, 'Husky - Black & White');
const legacy = { ...receipt, operation: { ...receipt.operation, answer: { breedId: 'husky', breedName: 'Husky' } } };
assert.equal(context.confirmedQuizEvents(legacy, variants)[0].imageSource, 'default.jpg');
assert.equal(context.confirmedQuizEvents(receipt, {})[0].imageSource, undefined, 'Missing assets never substitute another breed');
console.log('PASS: exact new-breed coat image/identity, mixed ID types, completion, coat-only rewards and legacy receipts.');

// The full-screen legendary reveal must receive the same awarded coat identity.
const { createLegendaryCelebrationQueue } = require('../lib/legendary-celebration-queue');
let pending;
const queue = createLegendaryCelebrationQueue(events => { pending = events; });
queue.reset('player');
queue.enqueue('player', ['azawakh'], [{ breedId: 'azawakh' }], { azawakh: 'azawakh__red' });
assert.equal(pending[0].coatId, 'azawakh__red');
queue.enqueue('player', ['azawakh'], [{ breedId: 'azawakh' }], { azawakh: 'azawakh__cream_white' });
assert.equal(pending.length, 1);
assert.equal(pending[0].coatId, 'azawakh__red', 'A repeated handoff cannot change an active reveal');
const provider = fs.readFileSync('components/trainer-path-provider.jsx', 'utf8');
const photoExpression = provider.match(/const legendaryPhoto = (.*);/)[1];
const catalog = require('../data/dog-breeds.json');
const red = catalog.breeds.find(b => b.breed_id === 'azawakh').coats.find(c => c.coat_name === 'azawakh__red');
const other = catalog.breeds.find(b => b.breed_id === 'azawakh').coats.find(c => c.coat_name !== 'azawakh__red');
for (const coatId of [red.coat_id, String(red.coat_id), red.coat_name]) {
  const photo = vm.runInNewContext(photoExpression, { bundledCatalog: catalog, legendaryEvent: { id: 'azawakh', coatId }, legendaryBreed: { defaultCoatId: other.coat_id } });
  assert.equal(photo.img_filename, red.img_filename, 'Awarded red coat overrides an unrelated default reveal photo');
}
queue.reset(null);
console.log('PASS: legendary handoff retains awarded coat IDs and resolves numeric/document IDs without substituting the default.');
