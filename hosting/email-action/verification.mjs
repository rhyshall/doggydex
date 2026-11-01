// Firebase remains the authority: never show success from URL parameters alone.
export async function verifyEmailAction({ params, auth, applyActionCode }) {
  const mode = params.get('mode');
  const code = params.get('oobCode');
  if (mode !== 'verifyEmail' || !code) return { state: 'invalid' };
  try {
    await applyActionCode(auth, code);
    return { state: 'success' };
  } catch (error) {
    return { state: error.code === 'auth/network-request-failed' ? 'offline' : 'invalid' };
  }
}
