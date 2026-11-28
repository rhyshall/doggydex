const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/interstitial-ads.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
function harness({ dev = false, live = false, platform = 'android', consent = true, environment, missing = null, audience = 'adult', regional = false } = {}) {
  const imports = [], probes = [], completions = [], configurations = [], requests = [], consentOptions = [];
  let observer, permissionObserver, uid = 'player';
  const account = () => ({ uid, status: ['teen', 'adult'].includes(audience) ? 'ready' : 'ask', audience });
  const calls = [], config = { extra: { admob: { liveAds: live } } };
  let info = { canRequestAds: consent, status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'REQUIRED' };
  let update = async () => info;
  let form = async () => info;
  let read = async () => info;
  let privacy = async () => {};
  let init = async () => {};
  const events = {};
  const sdk = {
    AdsConsent: {
      requestInfoUpdate: options => { consentOptions.push(options); calls.push('update'); return update(); },
      loadAndShowConsentFormIfRequired: async () => { calls.push('form'); return form(); },
      getConsentInfo: () => read(),
      showPrivacyOptionsForm: async () => { calls.push('privacy'); return privacy(); },
    },
    default: () => ({ setRequestConfiguration: async value => { configurations.push(value); calls.push('configure'); }, initialize: async () => { calls.push('init'); return init(); } }),
    MaxAdContentRating: { G: 'G' }, AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
    AdEventType: { LOADED: 'loaded', OPENED: 'opened', CLOSED: 'closed', ERROR: 'error' },
    InterstitialAd: { createForAdRequest: (id, options) => { requests.push(options); calls.push(id); return { addAdEventListener: (event, handler) => { events[event] = handler; return () => {}; }, load() {}, show() {} }; } },
  };
  const AppState = { currentState: 'active', addEventListener() {} };
  const context = vm.createContext({ __DEV__: dev, AppState, Constants: { expoConfig: config, executionEnvironment: environment }, Platform: { OS: platform },
    canRequestAudienceAds: () => ['teen', 'adult'].includes(audience),
    subscribeAdvertisingPermission: listener => { permissionObserver = listener; return () => {}; },
    configureAdDataProcessing: async () => true,
    getAccountAge: account, subscribeAccountAge: fn => { observer = fn; fn(account()); return () => {}; },
    loadAdvertisingPolicy: async () => audience === 'adult' || (audience === 'teen' && regional) ? { uid, audience, expiresAt: Date.now() + 300000 } : null,
    TurboModuleRegistry: { get: name => { probes.push(name); return name === missing ? null : {}; } },
    require: name => { imports.push(name); if (missing) throw Error('Native package must not be imported'); return sdk; }, AsyncStorage: {}, setAdMusicSuppressed() {},
    createInterstitialController: ({ createAd }) => ({
      ready: async () => {}, status: () => 'Completed since last ad: 2/2',
      complete: async id => { completions.push(id); },
      preload: () => { calls.push('preload'); createAd({ loaded() {}, opened() {}, closed() {}, error() {} }); },
      invalidate: () => calls.push('invalidate'), show: () => 'shown',
    }),
  });
  vm.runInContext(fs.readFileSync('lib/advertising-policy.js', 'utf8').replace(/export /g, ''), context);
  vm.runInContext(source, context);
  return { calls, imports, probes, completions, configurations, requests, consentOptions, context, AppState, events,
    withdraw: () => permissionObserver(),
    changeAccount(nextAudience, nextUid = 'other', approved = regional) { audience = nextAudience; uid = nextUid; regional = approved; observer(account()); },
    setUpdate: fn => { update = fn; }, setInfo: value => { info = value; },
    setForm: fn => { form = fn; }, setRead: fn => { read = fn; },
    setPrivacy: fn => { privacy = fn; }, setInit: fn => { init = fn; } };
}
(async () => {
  for (const audience of ['unknown', 'under13', 'teen']) {
    const restricted = harness({ audience, live: true });
    await restricted.context.initializeAdConsent();
    await restricted.context.prepareInterstitial(() => true);
    assert.equal(restricted.context.showInterstitialAtTransition(() => true), null);
    assert.equal(await restricted.context.showAdPrivacyOptions(), false);
    assert.deepEqual(restricted.imports, [], `${audience}: no SDK import`);
    assert.deepEqual(restricted.calls, [], `${audience}: no consent requests or ads`);
  }
  const hookSource = fs.readFileSync('hooks/use-interstitial-transition.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
  for (const options of [
    { environment: 'storeClient' }, { platform: 'ios' }, { platform: 'web' },
    ...['RNGoogleMobileAdsModule', 'RNGoogleMobileAdsConsentModule',
      'RNGoogleMobileAdsInterstitialModule', 'RNGoogleMobileAdsAppOpenModule',
      'RNGoogleMobileAdsRewardedModule', 'RNGoogleMobileAdsRewardedInterstitialModule',
      'RNGoogleMobileAdsNativeModule'].map(missing => ({ missing })),
  ]) {
    const unsupported = harness(options);
    await unsupported.context.recordCompletedQuiz('finished-run');
    await unsupported.context.prepareInterstitial(() => true);
    assert.equal(unsupported.context.showInterstitialAtTransition(() => true), null);
    assert.equal(await unsupported.context.showAdPrivacyOptions(), false);
    const probeCount = unsupported.probes.length;
    await unsupported.context.prepareInterstitial(() => true);
    assert.equal(unsupported.probes.length, probeCount, 'Cache unsupported native binary');
    unsupported.context.useRef = current => ({ current });
    unsupported.context.useEffect = effect => { effect(); };
    vm.runInContext(hookSource, unsupported.context);
    const navigate = unsupported.context.useInterstitialTransition({ runId: 'hook-run', completed: false, safe: true, focused: true, uid: 'player' });
    let navigations = 0;
    await navigate(() => { navigations++; });
    assert.equal(navigations, 1, 'Unsupported clients preserve results navigation');
    unsupported.context.showInterstitialAtTransition = () => { throw Error('Optional ad failure'); };
    await navigate(() => { navigations++; });
    assert.equal(navigations, 2, 'Optional SDK errors cannot block navigation');
    assert.deepEqual(unsupported.imports, [], 'Never import the native package in unsupported clients');
    assert.deepEqual(unsupported.completions, ['finished-run'], 'Completion bookkeeping remains available');
  }
  const h = harness();
  h.context.reportAdQuizActivity({ completed: false, focused: true, blockedReason: 'Game Over not visible' });
  assert.match(await h.context.getAdTestStatus(), /Ad diagnostics v3/);
  assert.match(await h.context.getAdTestStatus(), /Quiz in progress or tutorial; focused/);
  h.context.reportAdQuizActivity({ completed: true, focused: false, blockedReason: 'reward summary' });
  assert.match(await h.context.getAdTestStatus(), /Results: reward summary/);
  h.context.showInterstitialAtTransition(() => true);
  assert.equal(h.context.showInterstitialAtTransition(() => true), null);
  h.imports.length = 0;
  await h.context.recordCompletedQuiz('supported-run');
  assert.deepEqual(h.imports, [], 'Recording completion must not import or initialize AdMob');
  await h.context.prepareInterstitial(() => true);
  assert.deepEqual(h.calls.slice(0, 5), ['configure', 'update', 'form', 'init', 'preload']);
  assert(h.calls.includes('ca-app-pub-3940256099942544/1033173712'));
  await h.context.prepareInterstitial(() => true);
  assert.equal(h.calls.filter(c => c === 'init').length, 1);
  await h.context.showAdPrivacyOptions();
  assert(h.calls.indexOf('invalidate') < h.calls.indexOf('privacy'));
  const denied = harness({ consent: false }); await denied.context.prepareInterstitial(() => true);
  assert.equal(denied.calls.includes('init'), false);
  assert.equal(denied.context.showInterstitialAtTransition(() => true), null);
  const failed = harness({ consent: false }); failed.setUpdate(async () => { throw Error('offline'); });
  await failed.context.prepareInterstitial(() => true);
  assert.deepEqual(failed.calls, ['configure', 'update']);
  const stale = harness(); let resolve; let safe = true;
  stale.setUpdate(() => new Promise(done => { resolve = done; }));
  const preparing = stale.context.prepareInterstitial(() => safe);
  const duplicate = stale.context.prepareInterstitial(() => safe);
  await new Promise(resolve => setImmediate(resolve));
  safe = false; resolve({}); await Promise.all([preparing, duplicate]);
  assert.deepEqual(stale.calls, ['configure', 'update'], 'no duplicate request or late consent form');
  const resumed = harness(); let finishUpdate;
  resumed.setUpdate(() => new Promise(done => { finishUpdate = done; }));
  let previousScreenSafe = true;
  const inFlight = resumed.context.prepareInterstitial(() => previousScreenSafe);
  previousScreenSafe = false;
  const foreground = resumed.context.prepareInterstitial(() => true);
  await new Promise(resolve => setImmediate(resolve));
  finishUpdate({ canRequestAds: true }); await Promise.all([inFlight, foreground]);
  assert(resumed.calls.includes('preload'), 'Foreground results must resume the in-flight consent/preload handoff');
  for (const platform of ['web', 'ios']) {
    const other = harness({ platform }); await other.context.prepareInterstitial(() => true);
    assert.deepEqual(other.calls, []);
  }
  const dev = harness({ dev: true, live: true }); await dev.context.prepareInterstitial(() => true);
  assert(dev.calls.includes('ca-app-pub-3940256099942544/1033173712'));
  const production = harness({ live: true }); await production.context.prepareInterstitial(() => true);
  assert(production.calls.includes('ca-app-pub-2793506382927183/6154665522'));
  const startup = harness();
  const states = [];
  const unsubscribe = startup.context.subscribeAdConsent(value => states.push(value));
  await Promise.all([startup.context.initializeAdConsent(), startup.context.initializeAdConsent()]);
  assert.deepEqual(startup.calls, ['configure', 'update', 'form'], 'Startup gathers consent once without loading an ad');
  assert.equal(startup.context.getAdConsentState().required, true);
  assert(states.some(value => value.busy));
  assert.equal(states.at(-1).busy, false);
  await startup.context.initializeAdConsent();
  assert.equal(startup.calls.filter(call => call === 'update').length, 1, 'Successful startup is not repeated on every menu render');
  startup.setInfo({ canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
  await startup.context.prepareInterstitial(() => true);
  assert.equal(startup.context.getAdConsentState().required, false);
  assert.equal(await startup.context.showAdPrivacyOptions(), false, 'No options form when SDK says not required');
  unsubscribe();

  const cached = harness();
  cached.setUpdate(async () => { throw Error('network offline'); });
  await cached.context.prepareInterstitial(() => true);
  assert(!cached.calls.includes('preload'), 'Fresh consent refresh required; no borrowed prior account consent');
  assert.match(await cached.context.getAdTestStatus(), /Consent error: network offline/);

  cached.setUpdate(async () => ({ canRequestAds: true }));
  await cached.context.prepareInterstitial(() => true);
  assert.match(await cached.context.getAdTestStatus(), /Consent error: none/);

  const formFailure = harness();
  formFailure.setForm(async () => { throw Error('form unavailable'); });
  await formFailure.context.prepareInterstitial(() => true);
  assert(!formFailure.calls.includes('preload'), 'Failed consent gathering cannot authorize inventory');
  const unreadable = harness();
  unreadable.setRead(async () => { throw Error('consent info unavailable'); });
  await unreadable.context.prepareInterstitial(() => true);
  assert(!unreadable.calls.includes('preload'), 'Cannot request ads if SDK permission cannot be read');

  const revoked = harness();
  await revoked.context.prepareInterstitial(() => true);
  revoked.setPrivacy(async () => revoked.setInfo({ canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' }));
  await revoked.context.showAdPrivacyOptions();
  assert(revoked.calls.includes('invalidate'), 'Discard inventory before changing privacy choices');
  assert.equal(revoked.context.showInterstitialAtTransition(() => true), null);
  assert.equal(revoked.context.isAdPrivacyBusy(), false);

  const privacyFailure = harness();
  await privacyFailure.context.initializeAdConsent();
  privacyFailure.setPrivacy(async () => { throw Error('privacy form failed'); });
  await assert.rejects(privacyFailure.context.showAdPrivacyOptions(), /privacy form failed/);
  assert.equal(privacyFailure.context.isAdPrivacyBusy(), false);
  await privacyFailure.context.prepareInterstitial(() => true);
  assert(privacyFailure.calls.includes('preload'), 'Privacy form error cannot permanently disable SDK-permitted ads');

  const sdkFailure = harness();
  sdkFailure.setInit(async () => { throw Error('SDK failed'); });
  await sdkFailure.context.prepareInterstitial(() => true);
  assert.match(await sdkFailure.context.getAdTestStatus(), /SDK error: SDK failed/);
  assert.match(await sdkFailure.context.getAdTestStatus(), /Consent error: none/);
  sdkFailure.setInit(async () => {});
  await sdkFailure.context.prepareInterstitial(() => true);
  assert(sdkFailure.calls.includes('preload'));

  const deferred = harness();
  await deferred.context.initializeAdConsent(() => false);
  assert.deepEqual(deferred.calls, ['configure', 'update'], 'Refresh on deep-linked startup but defer form outside safe screens');
  await deferred.context.prepareInterstitial(() => true);
  assert(deferred.calls.includes('form'));

  const duringForm = harness();
  let closeForm;
  duringForm.setForm(() => new Promise(resolve => { closeForm = resolve; }));
  const opening = duringForm.context.initializeAdConsent();
  await new Promise(resolve => setImmediate(resolve));
  const resultsWaiting = duringForm.context.prepareInterstitial(() => true);
  closeForm({ canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' });
  await Promise.all([opening, resultsWaiting]);
  assert(duringForm.calls.includes('preload'), 'Results arriving during startup consent continue after dismissal');
  const loadFailure = harness();
  await loadFailure.context.prepareInterstitial(() => true);
  loadFailure.events.error({ code: 'googleMobileAds/no-fill', message: 'No inventory available' });
  const loadStatus = await loadFailure.context.getAdTestStatus();
  assert.match(loadStatus, /Ad load\/show error: googleMobileAds\/no-fill No inventory available/);
  assert.match(loadStatus, /Consent error: none/);
  assert.match(loadStatus, /Inventory unavailable after ad load\/show failure/);
  await loadFailure.context.prepareInterstitial(() => true);
  loadFailure.events.loaded();
  assert.match(await loadFailure.context.getAdTestStatus(), /Ad: Ad loaded/);
  assert.match(await loadFailure.context.getAdTestStatus(), /Ad load\/show error: none/);

  const teen = harness({ audience: 'teen', regional: true });
  teen.setInfo({ canRequestAds: true, status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
  await teen.context.prepareInterstitial(() => true);
  assert.deepEqual(teen.calls.slice(0, 4), ['configure', 'update', 'init', 'preload']);
  assert.equal(teen.configurations[0].tagForUnderAgeOfConsent, true);
  assert.equal(teen.configurations[0].tagForChildDirectedTreatment, false);
  assert.equal(teen.configurations[0].maxAdContentRating, 'G');
  assert.equal(teen.consentOptions[0].tagForUnderAgeOfConsent, true);
  assert.equal(teen.requests[0].requestNonPersonalizedAdsOnly, true);
  assert(!teen.calls.includes('form'));
  teen.withdraw();
  assert.equal(teen.context.showInterstitialAtTransition(() => true), null, 'Withdrawal invalidates inventory immediately');
  const oldBuild = harness({ audience: 'teen', regional: true });
  oldBuild.context.configureAdDataProcessing = async () => false;
  await oldBuild.context.prepareInterstitial(() => true);
  assert(!oldBuild.calls.includes('update') && !oldBuild.calls.includes('init') && !oldBuild.calls.includes('preload'), 'Missing native privacy bridge fails before consent or ads');
  for (const status of ['UNKNOWN', 'REQUIRED', 'OBTAINED']) {
    const uncertain = harness({ audience: 'teen', regional: true });
    uncertain.setInfo({ canRequestAds: true, status, privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
    await uncertain.context.prepareInterstitial(() => true);
    assert(!uncertain.calls.includes('preload'), status + ' is not a safe restricted result');
  }
  const teenFailure = harness({ audience: 'teen', regional: true });
  teenFailure.setUpdate(async () => { throw Error('offline'); });
  await teenFailure.context.prepareInterstitial(() => true);
  assert(!teenFailure.calls.includes('preload'));
  const switching = harness();
  await switching.context.prepareInterstitial(() => true);
  switching.changeAccount('teen', 'teen-player', true);
  assert.equal(switching.context.showInterstitialAtTransition(() => true), null, 'Do not reuse adult inventory');
  switching.setInfo({ canRequestAds: true, status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
  await switching.context.prepareInterstitial(() => true);
  assert.equal(switching.configurations.at(-1).tagForUnderAgeOfConsent, true);
  assert.equal(switching.requests.at(-1).requestNonPersonalizedAdsOnly, true);
  switching.changeAccount('adult', 'adult-two');
  await switching.context.prepareInterstitial(() => true);
  assert.equal(switching.configurations.at(-1).tagForUnderAgeOfConsent, false);
  assert.equal(switching.requests.at(-1).requestNonPersonalizedAdsOnly, undefined);
  assert.equal(switching.calls.filter(c => c === 'init').length, 1, 'SDK initialization stays single; age flags refresh');
  const racing = harness(); let finishAdult;
  racing.setUpdate(() => new Promise(resolve => { finishAdult = resolve; }));
  const pendingAdult = racing.context.prepareInterstitial(() => true);
  await new Promise(resolve => setImmediate(resolve));
  racing.changeAccount('teen', 'teen', true);
  racing.setInfo({ canRequestAds: true, status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
  racing.setUpdate(async () => ({ canRequestAds: true, status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'NOT_REQUIRED' }));
  const pendingTeen = racing.context.prepareInterstitial(() => true);
  finishAdult({ canRequestAds: true });
  await Promise.all([pendingAdult, pendingTeen]);
  assert.equal(racing.requests.length, 1);
  assert.equal(racing.requests[0].requestNonPersonalizedAdsOnly, true, 'Late adult consent cannot authorize an adult ad');
  console.log('AdMob consent ordering, refusal/error, stale forms, platform and test inventory checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
