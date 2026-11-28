import { doc, getDocFromServer } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase-services';
import { getAccountAge, isAccountAgeVerified } from './account-age';
import { resolveAdvertisingPolicy } from './advertising-policy';

const listeners = new Set(), locallyDisabled = new Set();
export function subscribeAdvertisingPermission(listener) { listeners.add(listener); return () => listeners.delete(listener); }
function invalidate() { listeners.forEach(listener => listener()); }
export async function getTeenAdvertisingChoice() {
  const { uid } = getAccountAge();
  if (!isAccountAgeVerified(uid)) return false;
  const snapshot = await getDocFromServer(doc(db, 'advertisingChoices', uid));
  return isAccountAgeVerified(uid) && !locallyDisabled.has(uid) && snapshot.data()?.version === 1 && snapshot.data()?.enabled === true;
}
export async function setTeenAdvertisingChoice(enabled) {
  const { uid } = getAccountAge();
  if (!isAccountAgeVerified(uid)) throw new Error('Account changed.');
  locallyDisabled.add(uid); invalidate();
  await httpsCallable(functions, 'setTeenAdvertisingChoice')({ accountUid: uid, enabled, version: 1 });
  if (enabled && isAccountAgeVerified(uid)) locallyDisabled.delete(uid);
  invalidate();
}

export async function loadAdvertisingPolicy() {
  const account = getAccountAge();
  if (!isAccountAgeVerified(account.uid)) return null;
  if (account.audience === 'adult') return resolveAdvertisingPolicy(account);
  if (account.audience !== 'teen' || locallyDisabled.has(account.uid)) return null;
  const stillCurrent = () => isAccountAgeVerified(account.uid) && getAccountAge().audience === 'teen' && !locallyDisabled.has(account.uid);
  try {
    const { data: challenge } = await httpsCallable(functions, 'getAdvertisingRegionChallenge')({});
    if (!challenge?.challenge || !stillCurrent()) return null;
    // Firebase owns endpoint configuration, so a service rollout needs no new APK.
    const url = challenge.regionServiceUrl || process.env.EXPO_PUBLIC_ADVERTISING_REGION_URL;
    if (typeof url !== 'string' || !/^https:\/\//.test(url)) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let result;
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge: challenge.challenge }), signal: controller.signal });
      if (!response.ok) return null;
      result = await response.json();
    } finally { clearTimeout(timeout); }
    if (!result?.proof || !stillCurrent()) return null;
    const { data: permission } = await httpsCallable(functions, 'getRegionalAdvertisingPermission')({ proof: result.proof });
    if (!stillCurrent()) return null;
    return resolveAdvertisingPolicy(account, permission);
  } catch { return null; }
}
