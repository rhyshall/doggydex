// Regional permission is server-managed, separate from permanent age eligibility.
// Locale, device timezone, a prior adult's consent and NPA alone grant no permission.
export function resolveAdvertisingPolicy(account, permission, now = Date.now()) {
  if (account?.status !== 'ready' || !account.uid) return null;
  if (account.audience === 'adult') return { uid: account.uid, audience: 'adult', expiresAt: Infinity };
  if (account.audience !== 'teen') return null;
  const expiresAt = permission?.expiresAt?.toMillis?.() ?? permission?.expiresAt;
  const checkedAt = permission?.checkedAt?.toMillis?.() ?? permission?.checkedAt;
  if (permission?.version !== 1 || permission?.mode !== 'restricted'
    || permission?.uid !== account.uid || permission?.regionalReviewApproved !== true
    || permission?.restrictedProcessingPermitted !== true
    || permission?.locationSource !== 'trusted-region-service'
    || !/^[A-Z]{2}(?:-[A-Z0-9]{1,3})?$/.test(permission?.region || '')
    || !Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt > 5 * 60 * 1000
    || !Number.isFinite(expiresAt) || expiresAt <= now || expiresAt > checkedAt + 5 * 60 * 1000) return null;
  return { uid: account.uid, audience: 'teen', region: permission.region, expiresAt };
}

export function advertisingRequestConfiguration(policy, api) {
  return {
    maxAdContentRating: api.MaxAdContentRating.G,
    // DoggyDex excludes under-13s; teen restriction is not a COPPA audience declaration.
    tagForChildDirectedTreatment: false,
    // Conservative across regional 13-16 consent thresholds: every teen gets TFUA.
    tagForUnderAgeOfConsent: policy.audience === 'teen',
  };
}
export function advertisingRequestOptions(policy) {
  return policy.audience === 'teen' ? { requestNonPersonalizedAdsOnly: true } : {};
}
