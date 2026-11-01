let signInTransitionPending = false;
let googleNavigation = null;

// AuthSession owns the matching live callback, including its PKCE exchange.
// Expo Router must not unmount the sign-in screen halfway through that work.
export function beginGoogleSignInNavigation(redirectUri, state) {
  const attempt = { redirectUri, state };
  googleNavigation = attempt;
  return () => { if (googleNavigation === attempt) googleNavigation = null; };
}

export function isGoogleSignInCallback(path) {
  if (!googleNavigation?.state) return false;
  try {
    const actual = new URL(path), expected = new URL(googleNavigation.redirectUri);
    return actual.protocol === expected.protocol && actual.host === expected.host
      && actual.pathname === expected.pathname && actual.searchParams.get('state') === googleNavigation.state;
  } catch { return false; }
}

export function beginSignInTransition() {
  signInTransitionPending = true;
}

export function finishSignInTransition() {
  signInTransitionPending = false;
  googleNavigation = null;
}

export function isSignInTransitionPending() {
  return signInTransitionPending;
}
