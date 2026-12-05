const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/interstitial-controller.js', 'utf8').replace(/export /g, '');
const context = vm.createContext({});
vm.runInContext(source, context);
const create = context.createInterstitialController;
const flush = () => new Promise(resolve => setImmediate(resolve));
function harness(saved) {
  let time = 1000000, active = true, value = saved, writesFail = false;
  const music = [], ads = [];
  const storage = {
    getItem: async () => value,
    setItem: async (_, next) => { if (writesFail) throw Error('disk full'); value = next; },
  };
  const controller = create({ storage, now: () => time, active: () => active,
    suppressMusic: suppressed => music.push(suppressed),
    createAd: handlers => {
      const ad = { handlers, loads: 0, shows: 0, removed: 0,
        load() { this.loads++; }, show() { this.shows++; },
        disposers: [() => ad.removed++],
      };
      ads.push(ad); return ad;
    },
  });
  return { controller, music, ads, storage,
    get saved() { return value; },
    tick: ms => { time += ms; },
    background: () => { active = false; controller.appStateChanged(); },
    foreground: () => { active = true; controller.appStateChanged(); },
    failWrites: () => { writesFail = true; },
    async complete(n, prefix = '') { for (let i = 0; i < n; i++) await controller.complete(prefix + i); },
    load() { controller.preload(); ads.at(-1).handlers.loaded(); },
  };
}
(async () => {
  const restored = harness(JSON.stringify({ completed: 4, servedAtCount: 2, lastShownAt: 999000, runs: [] }));
  await restored.controller.ready();
  assert.match(restored.controller.status(), /Completed since last ad: 2\/2/);
  assert.match(restored.controller.status(), /Cooldown remaining: 299s/);
  assert.equal(restored.ads.length, 0, 'Inspecting saved history does not load or show ads');
  const h = harness();
  await h.complete(1); h.load();
  assert.equal(h.controller.show(() => true), null, 'one completion is not enough');
  await h.controller.complete('1'); await h.controller.complete('1');
  assert.equal(JSON.parse(h.saved).completed, 2, 'duplicate completion is ignored');
  assert.equal(h.controller.show(() => false), null, 'rewards/quiz/onboarding gate');
  const shown = h.controller.show(() => true);
  assert(shown); assert.equal(h.controller.show(() => true), null, 'duplicate tap');
  await flush(); assert.equal(h.ads[0].shows, 1); assert.deepEqual(h.music, [true]);
  h.ads[0].handlers.opened(); h.background(); h.ads[0].handlers.closed();
  let finished = false; shown.then(() => { finished = true; }); await flush();
  assert.equal(finished, false, 'never navigate while backgrounded');
  h.foreground(); await shown; assert.deepEqual(h.music, [true, false]);
  assert.equal(h.ads[0].removed, 1, 'listeners removed on dismissal');
  await h.complete(2, 'next'); h.load(); h.tick(299999);
  assert.equal(h.controller.show(() => true), null, 'five-minute cooldown');
  h.tick(1); const second = h.controller.show(() => true); assert(second);
  await flush(); h.ads.at(-1).handlers.error(); await second;
  assert.equal(JSON.parse(h.saved).servedAtCount, 2, 'failed presentation preserves eligibility');
  const restarted = harness(h.saved); await restarted.complete(0); restarted.tick(300000); restarted.load();
  assert(restarted.controller.show(() => true), 'count and cooldown survive restart');
  await flush(); restarted.ads[0].handlers.closed();
  const unavailable = harness(); await unavailable.complete(2);
  assert.equal(unavailable.controller.show(() => true), null, 'no waiting for inventory');
  unavailable.controller.preload(); unavailable.ads[0].handlers.error();
  assert.equal(unavailable.ads[0].removed, 1);
  unavailable.load(); unavailable.tick(55 * 60 * 1000);
  assert.equal(unavailable.controller.show(() => true), null, 'expired ad cannot display');
  const race = harness(); await race.complete(2); race.load();
  let safe = true; const cancelled = race.controller.show(() => safe); safe = false;
  await flush(); await cancelled; assert.equal(race.ads[0].shows, 0, 'recheck before native display');
  assert.equal(JSON.parse(race.saved).servedAtCount, 0);
  const bad = harness('{invalid'); await bad.complete(2); bad.controller.preload();
  assert.equal(bad.controller.show(() => true), null, 'corrupt storage fails closed');
  const disk = harness(); await disk.complete(2); disk.load(); disk.failWrites();
  const denied = disk.controller.show(() => true); await flush(); await denied;
  assert.equal(disk.ads[0].shows, 0, 'do not display without durable reservation');
  const config = require('../app.config');
  for (const profile of ['development', 'preview', 'internal-testing', undefined]) {
    process.env.EAS_BUILD_PROFILE = profile; process.env.DOGGYDEX_PUBLIC_ADS_APPROVED = 'true';
    assert.equal(config({ config: {} }).extra.admob.liveAds, false, profile);
  }
  for (const profile of ['production', 'closed-testing', 'public-production']) {
    process.env.EAS_BUILD_PROFILE = profile;
    process.env.DOGGYDEX_PUBLIC_ADS_APPROVED = 'false';
    assert.equal(config({ config: {} }).extra.admob.liveAds, false);
    process.env.DOGGYDEX_PUBLIC_ADS_APPROVED = 'true';
    assert.equal(config({ config: {} }).extra.admob.liveAds, true);
    delete process.env.DOGGYDEX_PUBLIC_ADS_APPROVED;
    assert.equal(config({ config: {} }).extra.admob.liveAds, false);
  }
  const builds = require('../eas.json').build;
  const profileEnv = name => ({ ...(builds[name].extends ? profileEnv(builds[name].extends) : {}), ...builds[name].env });
  for (const profile of ['production', 'closed-testing', 'public-production', 'internal-testing']) {
    process.env.EAS_BUILD_PROFILE = profile;
    process.env.DOGGYDEX_PUBLIC_ADS_APPROVED = profileEnv(profile).DOGGYDEX_PUBLIC_ADS_APPROVED;
    assert.equal(config({ config: {} }).extra.admob.liveAds, profile !== 'internal-testing', profile + ' inherited inventory configuration');
  }
  console.log('Interstitial frequency, restart, lifecycle, failure and build safety tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
