// Only an in-memory, user-initiated verification can consume this callback.
// Never persist a deletion intent or resume deletion after a cold start.
let pending = null;
function beginGoogleReauthNavigation(redirectUri, state) {
  const attempt = { redirectUri, state };
  pending = attempt;
  return () => { if (pending === attempt) pending = null; };
}
function isGoogleReauthCallback(path) {
  if (!pending || !pending.state) return false;
  try {
    const actual = new URL(path), expected = new URL(pending.redirectUri);
    return actual.protocol === expected.protocol && actual.host === expected.host
      && actual.pathname === expected.pathname && actual.searchParams.get('state') === pending.state;
  } catch { return false; }
}
module.exports = { beginGoogleReauthNavigation, isGoogleReauthCallback };
