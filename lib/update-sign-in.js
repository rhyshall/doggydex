import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from 'firebase/auth';
import { Platform } from 'react-native';

// Fixed migration ID: do not tie this to versionCode or repeat on later updates.
const UPDATE_SIGN_IN_KEY = 'doggydex:migration:age-update-sign-in:v1';
let pending;

export function prepareUpdateSignIn(auth) {
  if (Platform.OS !== 'android') return Promise.resolve();
  if (!pending) {
    pending = (async () => {
      if (await AsyncStorage.getItem(UPDATE_SIGN_IN_KEY) === 'done') return;
      // Only release Firebase's restored session. The normal logout helper
      // clears account caches; this migration must preserve all player data.
      if (auth.currentUser) await signOut(auth);
      // Persist only after sign-out succeeds. If the app stops here, the next
      // launch is already signed out and safely finishes this marker write.
      await AsyncStorage.setItem(UPDATE_SIGN_IN_KEY, 'done');
    })().catch(error => {
      pending = undefined;
      throw error;
    });
  }
  return pending;
}
