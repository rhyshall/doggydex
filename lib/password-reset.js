import { sendPasswordResetEmail } from 'firebase/auth';

export const PASSWORD_RESET_MESSAGE = 'If an account exists for this email, you will receive a password reset link. Check your inbox and spam folder, open the link to choose a new password, then return here to sign in.';

export async function requestPasswordReset(auth, email) {
  const normalizedEmail = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Enter a valid email address.');
  }
  try {
    // Firebase's hosted handler verifies the email code and collects the new password.
    await sendPasswordResetEmail(auth, normalizedEmail);
  } catch (error) {
    // Give the same response regardless of whether an address is registered.
    if (error?.code === 'auth/user-not-found') return;
    const messages = {
      'auth/invalid-email': 'Enter a valid email address.',
      'auth/network-request-failed': 'Check your connection and try again.',
      'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    };
    throw new Error(messages[error?.code] || 'Could not send the reset email. Please try again.');
  }
}
