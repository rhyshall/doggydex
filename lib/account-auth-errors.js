export function accountAuthMessage(error, fallback, { verifyingPassword = false } = {}) {
  const messages = {
    'auth/weak-password': 'Your new password must be at least 8 characters.',
    'auth/password-does-not-meet-requirements': 'Your new password must meet the password requirements, including at least 8 characters.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'auth/requires-recent-login': 'For security, sign in again and retry this action.',
    'auth/network-request-failed': 'Check your connection and try again.',
    'auth/user-mismatch': 'Your signed-in account has changed. Sign in again and retry.',
    'auth/user-token-expired': 'Your session has expired. Sign in again and retry.',
    'auth/invalid-user-token': 'Your session has expired. Sign in again and retry.',
    'functions/not-found': 'Account deletion is temporarily unavailable. Please try again after the service is restored.',
    'functions/unavailable': 'Could not reach the account service. Check your connection and try again.',
    'functions/unauthenticated': 'Your session could not be verified. Sign in again and retry.',
    'functions/failed-precondition': 'Please verify your sign-in again, then retry deleting your account.',
    'functions/internal': 'The account service could not finish this request. Please try again later.',
  };
  if (verifyingPassword && error?.code === 'auth/wrong-password') {
    return 'Your current password is incorrect.';
  }
  if (error?.code === 'auth/invalid-credential') {
    return verifyingPassword
      ? 'Could not verify this account. Use the DoggyDex password for the email shown above. If it still fails, sign out and sign in again with that email and password.'
      : 'Your sign-in could not be verified. Sign in again and retry this action.';
  }
  return messages[error?.code] || fallback;
}
