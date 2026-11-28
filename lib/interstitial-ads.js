import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { AppState, Platform, TurboModuleRegistry } from 'react-native';
import { setAdMusicSuppressed } from './audio-manager';
import { createInterstitialController } from './interstitial-controller';
import { canRequestVerifiedAgeAds as canRequestAudienceAds, getAccountAge, subscribeAccountAge } from './account-age';
import { loadAdvertisingPolicy, subscribeAdvertisingPermission } from './advertising-permission';
import { advertisingRequestConfiguration, advertisingRequestOptions } from './advertising-policy';
import { configureAdDataProcessing } from './ad-data-processing';

export const PRODUCTION_INTERSTITIAL_ID = 'ca-app-pub-2793506382927183/6154665522';
export const TEST_INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';
let sdk, controller, consentPromise, sdkPromise, consentReady = false, initialized = false;
let consentComplete = false, privacyRequired = false;
let consentStatus = 'Not refreshed this session', consentError = '', sdkError = '', adError = '';
const consentListeners = new Set();
export function getAdConsentState() { return { required: policyCurrent() && policy.audience === 'adult' && privacyRequired, busy: privacyBusy }; }
export function subscribeAdConsent(listener) { consentListeners.add(listener); return () => consentListeners.delete(listener); }
function notifyConsent() { consentListeners.forEach(listener => listener(getAdConsentState())); }
const errorText = error => `${error?.code || ''} ${error?.message || 'Unknown error'}`.trim();
function applyConsent(api, info, epoch) {
  if (epoch !== accountEpoch || !policyCurrent()) return;
  consentReady = info.canRequestAds === true;
  privacyRequired = info.privacyOptionsRequirementStatus === api.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  consentStatus = consentReady ? 'SDK permits ad requests' : 'SDK does not permit ad requests';
  if (!consentReady) controller?.invalidate();
  notifyConsent();
}
let privacyBusy = false;
let sdkUnavailable = false;
let latestSafe = () => false;
let adStatus = 'Waiting for completed results in this app session';
let resultsBlockers = 'No completed results inspected in this app session';
let quizActivity = 'Quiz screen not visited in this app session';
let transitionStatus = 'No results navigation attempted';
export function reportAdQuizActivity({ completed, focused, blockedReason }) {
  quizActivity = `${completed ? 'Completed quiz' : 'Quiz in progress or tutorial'}; ${focused ? 'focused' : 'not focused'}`;
  if (completed) reportAdResultsBlockers(blockedReason);
}
export function reportAdResultsBlockers(reason) { resultsBlockers = reason || 'Results ready'; }
export function isAdTestBuild() { return __DEV__ || Constants.expoConfig?.extra?.admob?.liveAds !== true; }
export async function getAdTestStatus() {
  getSdk();
  const history = getController();
  await history.ready();
  return `Ad diagnostics v3\nConsent: ${consentStatus}\nConsent error: ${consentError || 'none'}\nPrivacy options: ${privacyRequired ? 'required' : 'not required or unknown'}\nAds SDK: ${initialized ? 'initialized' : 'not initialized'}\nSDK error: ${sdkError || 'none'}\nAd: ${adStatus}\nAd load/show error: ${adError || 'none'}\n${history.status()}\nQuiz: ${quizActivity}\nResults: ${resultsBlockers}\nTransition: ${transitionStatus}`;
}
const active = () => AppState.currentState === 'active';
let accountKey = '', accountEpoch = 0, policy = null, configuredEpoch = -1, consentEpoch = -1;
function policyCurrent() {
  const age = getAccountAge();
  return canRequestAudienceAds() && policy?.uid === age.uid && policy?.audience === age.audience && policy.expiresAt > Date.now();
}
function current(epoch) { return epoch === accountEpoch && policyCurrent(); }
subscribeAccountAge(age => {
  const key = [age.uid, age.status, age.audience].join(':');
  if (key === accountKey) return;
  accountKey = key; accountEpoch++;
  policy = null; configuredEpoch = -1; consentReady = false; consentComplete = false; privacyRequired = false;
  controller?.invalidate();
  notifyConsent();
});


subscribeAdvertisingPermission(() => {
  accountEpoch++;
  policy = null; configuredEpoch = -1; consentReady = false; consentComplete = false; privacyRequired = false;
  controller?.invalidate();
  notifyConsent();
});

// The package entry point eagerly imports all of these getEnforcing specs,
// including formats we do not display. Probe without importing that entry point.
const REQUIRED_NATIVE_MODULES = [
  'RNGoogleMobileAdsModule',
  'RNGoogleMobileAdsConsentModule',
  'RNGoogleMobileAdsInterstitialModule',
  'RNGoogleMobileAdsAppOpenModule',
  'RNGoogleMobileAdsRewardedModule',
  'RNGoogleMobileAdsRewardedInterstitialModule',
  'RNGoogleMobileAdsNativeModule',
];

function getSdk() {
  if (!policyCurrent()) { adStatus = 'Ads unavailable: age or regional permission not established'; return null; }
  if (Platform.OS !== 'android') { adStatus = 'Ads require Android'; return null; }
  if (Constants.executionEnvironment === 'storeClient') { adStatus = 'Ads require a development build, not Expo Go'; return null; }
  if (sdkUnavailable) return null;
  if (sdk) return sdk;
  try {
    const missing = REQUIRED_NATIVE_MODULES.find(name => TurboModuleRegistry.get(name) == null);
    if (missing) {
      adStatus = `Native module missing: ${missing}`;
      sdkUnavailable = true;
      return null;
    }
    sdk = require('react-native-google-mobile-ads');
    return sdk;
  } catch (error) {
    adStatus = `SDK unavailable: ${error?.message || 'unknown error'}`;
    sdkUnavailable = true;
    return null;
  }
}
function getController() {
  if (!controller) {
    const live = !__DEV__ && Constants.expoConfig?.extra?.admob?.liveAds === true;
    controller = createInterstitialController({
      storage: AsyncStorage, active, suppressMusic: setAdMusicSuppressed,
      createAd(handlers) {
        const api = getSdk();
        if (!api) throw new Error('Interstitial ads are unavailable in this client');
        if (!policyCurrent() || configuredEpoch !== accountEpoch || !consentReady || privacyBusy) throw new Error('SDK consent does not permit an ad request');
        const epoch = accountEpoch;
        const requestPolicy = policy;
        adStatus = 'Loading test/selected inventory';
        adError = '';
        let ad;
        try { ad = api.InterstitialAd.createForAdRequest(live ? PRODUCTION_INTERSTITIAL_ID : TEST_INTERSTITIAL_ID, advertisingRequestOptions(requestPolicy)); }
        catch (error) {
          adError = errorText(error);
          adStatus = 'Inventory unavailable: ad creation failed';
          throw error;
        }
        return {
          load: () => {
            try { if (!current(epoch)) throw new Error('Advertising permission changed'); return ad.load(); }
            catch (error) { adError = errorText(error); adStatus = 'Inventory unavailable: ad load failed'; throw error; }
          },
          show: async () => {
            try { if (!current(epoch)) throw new Error('Advertising permission changed'); return await ad.show(); }
            catch (error) { adError = errorText(error); adStatus = 'Ad show failed'; throw error; }
          },
          disposers: Object.entries({ LOADED: 'loaded', OPENED: 'opened', CLOSED: 'closed', ERROR: 'error' })
            .map(([event, name]) => ad.addAdEventListener(api.AdEventType[event], error => {
              if (name === 'error') adError = errorText(error);
              adStatus = name === 'error' ? 'Inventory unavailable after ad load/show failure' : `Ad ${name}`;
              handlers[name](error);
            })),
        };
      },
    });
    // One app-lifetime listener; screen unmounts must not release an open native ad.
    AppState.addEventListener('change', () => controller.appStateChanged());
  }
  return controller;
}

export function recordCompletedQuiz(runId) {
  return getController()?.complete(runId) ?? Promise.resolve();
}

// Refresh once per launch; retry failed/deferred gathering at the next safe
// opportunity. Only UMP's current canRequestAds value grants permission.
export function initializeAdConsent(isSafe = () => true) {
  latestSafe = isSafe;
  if (!canRequestAudienceAds() || !active()) return Promise.resolve();
  const epoch = accountEpoch;
  if (consentPromise) {
    const pendingEpoch = consentEpoch;
    return consentPromise.then(() => {
      if (pendingEpoch !== epoch && epoch === accountEpoch && !privacyBusy) return initializeAdConsent(isSafe);
    });
  }
  if (privacyBusy) return Promise.resolve();
  if (consentComplete && current(epoch)) return Promise.resolve();
  const safeNow = () => current(epoch) && active() && latestSafe();
  consentEpoch = epoch;
  consentPromise = (async () => {
    // Finish any prior native initialization before changing global age flags.
    if (sdkPromise) await sdkPromise.catch(() => {});
    const next = await loadAdvertisingPolicy();
    if (epoch !== accountEpoch) return;
    policy = next;
    if (!policyCurrent()) { consentReady = false; controller?.invalidate(); return; }
    const api = getSdk();
    if (!api) return;
    consentError = '';
    consentStatus = 'Refreshing consent information';
    try {
      if (!await configureAdDataProcessing(policy)) throw new Error('This build cannot enforce restricted advertising data processing.');
      if (!current(epoch)) return;
      await api.default().setRequestConfiguration(advertisingRequestConfiguration(policy, api));
      if (!current(epoch)) return;
      configuredEpoch = epoch;
      applyConsent(api, await api.AdsConsent.requestInfoUpdate({ tagForUnderAgeOfConsent: policy.audience === 'teen' }), epoch);
      if (!safeNow()) return;
      // TFUA is not parental consent. Do not display an adult consent form to teens.
      if (policy.audience === 'teen') {
        const info = await api.AdsConsent.getConsentInfo();
        if (!current(epoch)) return;
        if (info.status !== 'NOT_REQUIRED' || info.privacyOptionsRequirementStatus !== 'NOT_REQUIRED') {
          consentReady = false; controller?.invalidate(); return;
        }
        applyConsent(api, info, epoch);
      } else {
        privacyBusy = true;
        notifyConsent();
        applyConsent(api, await api.AdsConsent.loadAndShowConsentFormIfRequired(), epoch);
      }
      if (current(epoch)) consentComplete = true;
    } catch (error) {
      if (epoch !== accountEpoch) return;
      consentError = errorText(error);
      // A teen must have a fresh successful restricted consent refresh. Never
      // borrow consent from a prior adult or infer permission from TFUA alone.
      consentReady = false;
      controller?.invalidate();
    } finally {
      privacyBusy = false;
      notifyConsent();
    }
  })().finally(() => { consentPromise = null; });
  return consentPromise;
}

// Only results screens preload inventory. Startup gathers consent, not ads.
export async function prepareInterstitial(isSafe) {
  const epoch = accountEpoch;
  if (!active() || !isSafe() || (privacyBusy && !consentPromise)) return;
  await initializeAdConsent(isSafe);
  const api = getSdk();
  const safeNow = () => current(epoch) && active() && isSafe() && !privacyBusy;
  if (!api || configuredEpoch !== epoch || !consentReady) return;
  if (!safeNow()) return;
  try {
    applyConsent(api, await api.AdsConsent.getConsentInfo(), epoch);
  } catch (error) {
    consentReady = false;
    consentError = errorText(error);
    consentStatus = 'Unable to verify SDK permission';
    controller?.invalidate();
    return;
  }
  if (!consentReady || !safeNow()) return;
  try {
    if (!initialized) {
      if (!sdkPromise) sdkPromise = (async () => {
        sdkError = '';
        if (!consentReady || !safeNow()) return;
        await api.default().initialize();
        initialized = true;
      })().finally(() => { sdkPromise = null; });
      await sdkPromise;
    }
    if (initialized && consentReady && safeNow()) {
      getController()?.preload();
    }
  } catch (error) {
    sdkError = errorText(error);
  }
}

export function showInterstitialAtTransition(isSafe) {
  const epoch = accountEpoch;
  if (!current(epoch) || configuredEpoch !== epoch) return null;
  if (!consentReady || privacyBusy || consentPromise) {
    transitionStatus = privacyBusy ? 'Skipped: consent form busy' : 'Skipped: consent/SDK preparation incomplete';
    return null;
  }
  if (!isSafe()) { transitionStatus = `Skipped: ${resultsBlockers}`; return null; }
  const result = getController()?.show(() => current(epoch) && isSafe()) ?? null;
  transitionStatus = result ? 'Ad requested at results navigation' : 'Skipped: inventory, count, cooldown, or app state';
  return result;
}

export function isAdPrivacyBusy() { return privacyBusy; }

export async function showAdPrivacyOptions(isSafe = () => true) {
  const epoch = accountEpoch;
  const api = getSdk();
  if (!api || policy?.audience !== 'adult' || privacyBusy || consentPromise || !privacyRequired || !active() || !isSafe()) return false;
  privacyBusy = true; consentReady = false;
  notifyConsent();
  controller?.invalidate();
  try {
    consentError = '';
    await api.AdsConsent.showPrivacyOptionsForm();
    return true;
  } catch (error) {
    consentError = errorText(error);
    throw error;
  } finally {
    try { applyConsent(api, await api.AdsConsent.getConsentInfo(), epoch); }
    catch (error) { consentReady = false; consentError = errorText(error); consentStatus = 'Unable to verify SDK permission'; }
    privacyBusy = false;
    notifyConsent();
  }
}
