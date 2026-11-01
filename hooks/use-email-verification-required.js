import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase-services';
import { requiresEmailVerification } from '@/lib/email-verification';

export function useEmailVerificationRequired() {
  const [required, setRequired] = useState(() => requiresEmailVerification(auth.currentUser));
  useEffect(() => onIdTokenChanged(auth, (user) => setRequired(requiresEmailVerification(user))), []);
  return required;
}
