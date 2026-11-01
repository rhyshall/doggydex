import { sendEmailVerification } from 'firebase/auth';

export function requiresEmailVerification(user) {
  return Boolean(user && !user.emailVerified
    && user.providerData?.some((provider) => provider.providerId === 'password'));
}

const requests = new Map();
export const VERIFICATION_RESEND_DELAY = 60000;

export async function requestVerificationEmail(user) {
  if (!requiresEmailVerification(user)) return null;
  const previous = requests.get(user.uid);
  if (previous?.pending) return previous.pending;
  if (previous?.sentAt && Date.now() - previous.sentAt < VERIFICATION_RESEND_DELAY) return previous.sentAt;
  const entry = { sentAt: previous?.sentAt || 0, pending: null };
  requests.set(user.uid, entry);
  entry.pending = sendEmailVerification(user).then(() => {
    entry.sentAt = Date.now();
    return entry.sentAt;
  }).finally(() => { entry.pending = null; });
  return entry.pending;
}
