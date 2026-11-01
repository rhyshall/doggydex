import { isGoogleReauthCallback } from '@/lib/google-reauth-navigation';
import { isGoogleSignInCallback } from '@/lib/auth-transition';

export function redirectSystemPath({ path, initial }) {
  // AuthSession receives the original Linking event and completes PKCE. Keep
  // Expo Router from also navigating away from the pending Account operation.
  if (!initial && (isGoogleReauthCallback(path) || isGoogleSignInCallback(path))) return '';
  return path;
}
