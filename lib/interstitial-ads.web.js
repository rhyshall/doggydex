// Web never loads the native ads SDK or requests advertising consent/inventory.
// Platform resolution keeps native-only dependencies out of browser/SSR bundles.
export function getAdConsentState() { return { required: false, busy: false }; }
export function subscribeAdConsent() { return () => {}; }
export function reportAdQuizActivity() {}
export function reportAdResultsBlockers() {}
export function isAdTestBuild() { return true; }
export async function getAdTestStatus() { return 'Ads are unavailable on web.'; }
export async function recordCompletedQuiz() {}
export async function initializeAdConsent() {}
export async function prepareInterstitial() {}
export function showInterstitialAtTransition() { return null; }
export function isAdPrivacyBusy() { return false; }
export async function showAdPrivacyOptions() { return false; }
