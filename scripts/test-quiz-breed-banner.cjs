const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const body = source.match(/const presentConfirmedDiscovery = useCallback\(\(receipt, onComplete\) => \{([\s\S]*?)\n  \}, \[catalogVariantMap, showProgressionReward\]\);/)[1];
let banner, full, finished = 0; const sounds = [];
const context = vm.createContext({ catalogVariantMap: { Poodle: [{ id: 'white', coat: 'White' }] },
  rewardAnswerAnchor: { current: null }, getQuizImageSource: coat => coat.id, formatCoatLabel: label => label,
  setCoatNotification: value => { banner = value; }, playSoundEffect: sound => sounds.push(sound),
  SFX: { BREED_COMPLETE: 'complete', DISCOVERY: 'discovery' },
  showProgressionReward: (reward, unused, delay, done) => { full = reward; done(); },
});
const present = vm.runInContext(`(receipt, onComplete) => {${body}}`, context);
const receipt = { operation: { id: 'one', answer: { breedName: 'Poodle', breedId: 'poodle', answeredCoatId: 'white' } }, reward: { isNewBreed: true, newlyUnlockedCoats: ['white'] } };
present(receipt, () => finished++);
assert.equal(banner.kind, 'breed'); assert.equal(banner.coats[0].imageSource, 'white');
assert.equal(full, undefined); assert.equal(sounds.length, 0); assert.equal(finished, 0);
banner.onComplete(); assert.equal(finished, 1);
present({ ...receipt, reward: { ...receipt.reward, didCompleteBreed: true } }, () => finished++);
assert.equal(full, undefined); banner.onComplete();
assert.equal(full.isNewBreed, false); assert.equal(full.didCompleteBreed, true);
assert.deepEqual(sounds, ['complete']); assert.equal(finished, 2);
const notification = fs.readFileSync('components/coat-discovery-notification.jsx', 'utf8');
assert(notification.includes('starterBonus ? SFX.STARTER_BONUS : SFX.COAT_UNLOCK'));
assert(fs.readFileSync('components/mystery-friends.jsx', 'utf8').includes('playSoundEffect(SFX.DISCOVERY, { wildcard })'));
console.log('PASS: quiz breed banner, exact photo, deferred completion, completion reward and Wildcard-specific discovery sound.');
