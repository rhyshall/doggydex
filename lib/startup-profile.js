import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from './firebase-services';
import { upsertUserProfile } from './user-store';

export async function ensureStartupProfile(user) {
  // Restoration is a read, not a fresh sign-in. Do not rewrite legacy account
  // fields or wait for a queued last-login write on every application launch.
  const snapshot = await getDocFromServer(doc(db, 'users', user.uid));
  if (auth.currentUser?.uid !== user.uid) return;
  if (!snapshot.exists()) await upsertUserProfile(user);
}
