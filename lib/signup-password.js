export const SIGNUP_PASSWORD_GUIDANCE = 'At least 8 characters';

export function getSignupPasswordError(password) {
  if (password.length < 8) return 'Use at least 8 characters for your password.';
  return null;
}
