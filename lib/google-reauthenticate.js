import * as AuthSession from 'expo-auth-session';
import { discovery } from 'expo-auth-session/providers/google';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup } from 'firebase/auth';
import { beginGoogleReauthNavigation } from './google-reauth-navigation';

// Verify the existing Firebase user; never sign out or sign in as a new user.
export async function reauthenticateGoogle(user) {
  if (Platform.OS === 'web') {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ login_hint: user.email || '' });
    return reauthenticateWithPopup(user, provider);
  }
  const androidClientId = process.env.EXPO_PUBLIC_ANDROID_CLIENT_ID || process.env.ANDROID_CLIENT_ID;
  const clientId = Platform.OS === 'android' ? androidClientId
    : process.env.EXPO_PUBLIC_IOS_CLIENT_ID || process.env.IOS_CLIENT_ID;
  if (!clientId) throw new Error('Google verification is unavailable in this build.');
  const applicationId = Constants.expoConfig?.ios?.bundleIdentifier || Constants.platform?.ios?.bundleIdentifier;
  if (Platform.OS === 'ios' && !applicationId) throw new Error('Google verification is unavailable in this build.');
  // Match the native sign-in redirect and use a fresh PKCE code exchange.
  const redirectUri = AuthSession.makeRedirectUri({
    scheme: 'dogquiz',
    native: Platform.OS === 'android'
      ? `com.googleusercontent.apps.${clientId.replace('.apps.googleusercontent.com', '')}:/oauthredirect`
      : `${applicationId}:/oauthredirect`,
  });
  const request = new AuthSession.AuthRequest({
    clientId, redirectUri, responseType: AuthSession.ResponseType.Code, usePKCE: true,
    scopes: ['openid', 'profile', 'email'], extraParams: { login_hint: user.email || '' },
  });
  const finishNavigation = beginGoogleReauthNavigation(redirectUri, request.state);
  try {
  const result = await request.promptAsync(discovery);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw Object.assign(new Error('Google verification canceled.'), { code: 'auth/popup-closed-by-user' });
  }
  if (result.type !== 'success' || !result.params.code) {
    throw Object.assign(new Error('Google verification failed.'), { code: 'auth/invalid-credential' });
  }
  const tokens = await AuthSession.exchangeCodeAsync({
    clientId, redirectUri, code: result.params.code,
    extraParams: { code_verifier: request.codeVerifier },
  }, discovery);
  if (!tokens.idToken) throw Object.assign(new Error('Missing Google token.'), { code: 'auth/invalid-credential' });
  return await reauthenticateWithCredential(user, GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken));
  } finally {
    finishNavigation();
  }
}
