import { SplashTransition } from '@/components/splash-transition';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { clearLocalAccountState } from '@/lib/auth-session';
import { auth, db } from '@/lib/firebase-services';
import { resolveProfilePhotoURL } from '@/lib/profile-photo';
import { getUserProfileUsername, setUserProfileUsername, USERNAME_TAKEN_ERROR_CODE } from '@/lib/user-store';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import {
  EmailAuthProvider, GoogleAuthProvider, deleteUser, onAuthStateChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, updatePassword, updateProfile,
} from 'firebase/auth';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp,
  setDoc, where, writeBatch,
} from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 20;
const MAX_PROFILE_PHOTO_BASE64_LENGTH = 700000;

function sanitizeUsername(value) {
  return String(value || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, USERNAME_MAX_LENGTH);
}

function authMessage(error, fallback) {
  const messages = {
    'auth/invalid-credential': 'Your current password is incorrect.',
    'auth/wrong-password': 'Your current password is incorrect.',
    'auth/weak-password': 'Your new password must be at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'auth/requires-recent-login': 'For security, sign in again and retry this action.',
    'auth/network-request-failed': 'Check your connection and try again.',
  };
  return messages[error?.code] || fallback;
}

function googlePhotoURL(user) {
  return user?.providerData?.find((provider) => provider.providerId === 'google.com')?.photoURL || null;
}

function logPhotoStorageError(action, error, details = {}) {
  console.log(`[ACCOUNT][ERROR] Profile photo ${action} failed`, {
    code: error?.code || null,
    message: error?.message || String(error),
    serverResponse: error?.serverResponse || error?.customData?.serverResponse || null,
    name: error?.name || null,
    ...details,
  });
}

async function deleteRefs(refs) {
  for (let index = 0; index < refs.length; index += 450) {
    const batch = writeBatch(db);
    refs.slice(index, index + 450).forEach((documentRef) => batch.delete(documentRef));
    await batch.commit();
  }
}

async function deleteDoggyDexData(user, username) {
  const uid = user.uid;
  const [progress, coats, badges] = await Promise.all([
    getDocs(collection(db, 'users', uid, 'breedProgress')),
    getDocs(query(collection(db, 'user_coats'), where('user_id', '==', uid))),
    getDocs(query(collection(db, 'user_breed_badges'), where('user_id', '==', uid))),
  ]);
  await deleteRefs([...progress.docs, ...coats.docs, ...badges.docs].map((item) => item.ref));
  await Promise.all([
    deleteDoc(doc(db, 'users', uid)),
    deleteDoc(doc(db, 'userProgress', uid)).catch(() => {}),
    username ? deleteDoc(doc(db, 'usernames', username.toLowerCase())).catch(() => {}) : Promise.resolve(),
  ]);
}

function Feedback({ value }) {
  if (!value) return null;
  return <ThemedText style={value.type === 'success' ? styles.success : styles.error}>{value.text}</ThemedText>;
}

export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [savedUsername, setSavedUsername] = useState('');
  const [photoURL, setPhotoURL] = useState(null);
  const [hasCustomPhoto, setHasCustomPhoto] = useState(false);
  const [editingUsername, setEditingUsername] = useState(false);
  const [editingPassword, setEditingPassword] = useState(false);
  const [usernameFeedback, setUsernameFeedback] = useState(null);
  const [photoNotice, setPhotoNotice] = useState(null);
  const [passwordFeedback, setPasswordFeedback] = useState(null);
  const [savingUsername, setSavingUsername] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteFeedback, setDeleteFeedback] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) { router.replace('/doggydex'); return; }
    setUser(firebaseUser);
    try {
      const [storedUsername, profile] = await Promise.all([
        getUserProfileUsername(firebaseUser.uid), getDoc(doc(db, 'users', firebaseUser.uid)),
      ]);
      const nextUsername = storedUsername || firebaseUser.displayName || '';
      setUsername(nextUsername);
      setSavedUsername(nextUsername);
      setPhotoURL(resolveProfilePhotoURL(profile.data(), firebaseUser.photoURL || null));
      setHasCustomPhoto(Boolean(profile.data()?.profilePhotoBase64 || profile.data()?.profilePhotoDataUrl || profile.data()?.customPhotoURL));
    } catch (error) {
      console.warn('Failed to load account profile', error);
      setUsername(firebaseUser.displayName || '');
      setSavedUsername(firebaseUser.displayName || '');
      setPhotoURL(firebaseUser.photoURL || null);
    } finally { setLoading(false); }
  }), [router]);

  useEffect(() => {
    if (!photoNotice) return undefined;
    const timeout = setTimeout(() => setPhotoNotice(null), 3200);
    return () => clearTimeout(timeout);
  }, [photoNotice]);

  const providers = useMemo(() => user?.providerData?.map((provider) => provider.providerId) || [], [user]);
  const hasPassword = providers.includes('password');
  const hasGoogle = providers.includes('google.com');

  async function choosePhoto() {
    setPhotoNotice(null);
    let ImagePicker;
    try {
      ImagePicker = await import('expo-image-picker');
    } catch (error) {
      console.warn('Profile photo picker is unavailable in this native build', error);
      Alert.alert(
        'App update required',
        'Rebuild and reinstall the DoggyDex development app to enable profile photo editing.',
      );
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPhotoNotice('Photo library access is needed to choose a profile photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.25, base64: true,
    });
    if (result.canceled || !result.assets?.[0]?.uri || !user) return;
    const selectedAsset = result.assets[0];
    setUploadingPhoto(true);
    try {
      if (!selectedAsset.base64) throw new Error('Image picker did not return image data.');
      if (selectedAsset.base64.length > MAX_PROFILE_PHOTO_BASE64_LENGTH) {
        const sizeError = new Error('Compressed profile image is too large for Firestore.');
        sizeError.code = 'profile-photo/too-large';
        throw sizeError;
      }
      const mimeType = selectedAsset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      const displayPhotoURL = `data:${mimeType};base64,${selectedAsset.base64}`;
      await setDoc(doc(db, 'users', user.uid), {
        profilePhotoBase64: selectedAsset.base64,
        profilePhotoContentType: mimeType,
        profilePhotoDataUrl: null,
        photoURL: googlePhotoURL(user),
        customPhotoURL: null,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      setPhotoURL(displayPhotoURL);
      setHasCustomPhoto(true);
      setPhotoNotice('Profile photo updated.');
    } catch (error) {
      logPhotoStorageError('upload', error, {
        uid: user.uid,
        sourceUriScheme: selectedAsset.uri.split(':')[0] || 'unknown',
        mimeType: selectedAsset.mimeType || null,
        fileSize: selectedAsset.fileSize || null,
      });
      setPhotoNotice('Couldn’t update profile photo. Try again.');
    } finally { setUploadingPhoto(false); }
  }

  async function removePhoto() {
    if (!user) return;
    setUploadingPhoto(true);
    const fallback = googlePhotoURL(user);
    try {
      await setDoc(doc(db, 'users', user.uid), {
        profilePhotoBase64: null,
        profilePhotoContentType: null,
        profilePhotoDataUrl: null,
        photoURL: fallback,
        customPhotoURL: null,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      setPhotoURL(fallback);
      setHasCustomPhoto(false);
      setPhotoNotice('Profile photo removed.');
    } catch (error) {
      logPhotoStorageError('removal', error, { uid: user.uid });
      setPhotoNotice('Couldn’t remove profile photo. Try again.');
    } finally { setUploadingPhoto(false); }
  }

  function confirmRemovePhoto() {
    Alert.alert('Remove profile photo?', 'Your Google photo will be restored when available.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: removePhoto },
    ]);
  }

  function openPhotoActions() {
    const actions = [{ text: 'Choose new photo', onPress: choosePhoto }];
    if (hasCustomPhoto) {
      actions.push({ text: 'Remove profile photo', style: 'destructive', onPress: confirmRemovePhoto });
    }
    actions.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Profile photo', undefined, actions);
  }

  async function saveUsername() {
    const normalized = username.trim();
    setUsernameFeedback(null);
    if (normalized.length < USERNAME_MIN_LENGTH) {
      setUsernameFeedback({ type: 'error', text: `Username must be at least ${USERNAME_MIN_LENGTH} characters.` }); return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(normalized)) {
      setUsernameFeedback({ type: 'error', text: 'Use only letters, numbers, and underscores.' }); return;
    }
    setSavingUsername(true);
    try {
      const saved = await setUserProfileUsername(user, normalized);
      await updateProfile(user, { displayName: saved }).catch(() => {});
      setUsername(saved); setSavedUsername(saved); setEditingUsername(false);
      setUsernameFeedback({ type: 'success', text: 'Username updated.' });
    } catch (error) {
      const text = error?.code === USERNAME_TAKEN_ERROR_CODE ? 'That username is already taken.' : 'Could not update your username.';
      setUsernameFeedback({ type: 'error', text });
    } finally { setSavingUsername(false); }
  }

  async function changePassword() {
    setPasswordFeedback(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordFeedback({ type: 'error', text: 'Complete all password fields.' }); return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'error', text: 'New passwords do not match.' }); return;
    }
    if (newPassword.length < 6 || !user?.email) {
      setPasswordFeedback({ type: 'error', text: 'Your new password must be at least 6 characters.' }); return;
    }
    setChangingPassword(true);
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
      await updatePassword(user, newPassword);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setEditingPassword(false);
      setPasswordFeedback({ type: 'success', text: 'Password changed successfully.' });
    } catch (error) {
      setPasswordFeedback({ type: 'error', text: authMessage(error, 'Could not change your password.') });
    } finally { setChangingPassword(false); }
  }

  async function confirmDelete() {
    if (!user) return;
    setDeleteFeedback(null); setDeleting(true);
    try {
      if (hasPassword) {
        if (!deletePassword || !user.email) {
          setDeleteFeedback({ type: 'error', text: 'Enter your current password to confirm.' }); return;
        }
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, deletePassword));
      } else if (hasGoogle && Platform.OS === 'web') {
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
      } else if (hasGoogle) {
        const lastSignIn = new Date(user.metadata.lastSignInTime || 0).getTime();
        if (Date.now() - lastSignIn > 5 * 60 * 1000) {
          setDeleteFeedback({ type: 'error', text: 'For security, sign out, sign back in with Google, then return here to delete your account.' }); return;
        }
      }
      await deleteDoggyDexData(user, savedUsername);
      await deleteUser(user);
      await clearLocalAccountState();
      setDeleteVisible(false);
      router.replace('/doggydex');
    } catch (error) {
      console.warn('Failed to delete account', error);
      setDeleteFeedback({ type: 'error', text: authMessage(error, 'Could not delete your account.') });
    } finally { setDeleting(false); }
  }

  if (loading) return <SplashTransition />;
  const avatarLetter = (savedUsername || 'T').charAt(0).toUpperCase();

  return <ThemedView style={styles.screen}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, {
        paddingTop: Math.max(insets.top + 12, 28), paddingBottom: insets.bottom + 30,
      }]}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="Go back" onPress={() => router.back()} style={styles.backButton}><MaterialIcons name="arrow-back" size={23} color={DoggyDexTheme.colors.text} /></Pressable>
          <ThemedText style={styles.title}>Account</ThemedText><View style={styles.headerSpacer} />
        </View>

        <View style={styles.identity}>
          <Pressable accessibilityLabel="Profile photo actions" disabled={uploadingPhoto} onPress={openPhotoActions} style={styles.avatarRing}>
            {photoURL ? <Image source={{ uri: photoURL }} style={styles.avatar} contentFit="cover" /> : <View style={[styles.avatar, styles.avatarFallback]}><ThemedText style={styles.avatarLetter}>{avatarLetter}</ThemedText></View>}
            <View style={styles.cameraBadge}>{uploadingPhoto ? <ActivityIndicator size="small" color="#FFF" /> : <MaterialIcons name="photo-camera" size={18} color="#FFF" />}</View>
          </Pressable>
          <ThemedText style={styles.identityName}>{savedUsername || 'Trainer'}</ThemedText>
          <ThemedText style={styles.identityEmail}>{user?.email || 'No email address'}</ThemedText>
        </View>

        <Section title="PROFILE">
          {!editingUsername ? <Row label="Username" value={savedUsername || 'Set a username'} onPress={() => { setUsername(savedUsername); setEditingUsername(true); setUsernameFeedback(null); }} /> :
            <View style={styles.editor}><ThemedText style={styles.editorTitle}>Edit username</ThemedText><TextInput value={username} onChangeText={(value) => setUsername(sanitizeUsername(value))} autoCapitalize="none" autoCorrect={false} maxLength={USERNAME_MAX_LENGTH} style={styles.input} /><Actions onCancel={() => { setEditingUsername(false); setUsername(savedUsername); }} onSave={saveUsername} loading={savingUsername} /></View>}
          <Feedback value={usernameFeedback} /><View style={styles.divider} />
          <View style={styles.row}><View style={styles.rowCopy}><ThemedText style={styles.rowLabel}>Email</ThemedText><ThemedText style={styles.rowValue}>{user?.email || 'Unavailable'}</ThemedText>{hasGoogle ? <ThemedText style={styles.rowHint}>Managed by Google</ThemedText> : null}</View><MaterialIcons name={hasGoogle ? 'lock-outline' : 'mail-outline'} size={20} color="#A29486" /></View>
        </Section>

        <Section title="SIGN-IN & SECURITY">
          {hasPassword ? <>{!editingPassword ? <Row label="Change Password" value="Update your sign-in password" onPress={() => { setEditingPassword(true); setPasswordFeedback(null); }} /> :
            <View style={styles.editor}><ThemedText style={styles.editorTitle}>Change password</ThemedText><PasswordInput placeholder="Current password" value={currentPassword} onChangeText={setCurrentPassword} /><PasswordInput placeholder="New password" value={newPassword} onChangeText={setNewPassword} /><PasswordInput placeholder="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} /><Actions onCancel={() => setEditingPassword(false)} onSave={changePassword} loading={changingPassword} saveLabel="Update" /></View>}<Feedback value={passwordFeedback} /></> :
            <View style={styles.connected}><View style={styles.googleBadge}><ThemedText style={styles.googleText}>G</ThemedText></View><View style={styles.rowCopy}><ThemedText style={styles.rowLabel}>Connected with Google</ThemedText><ThemedText style={styles.rowValue}>Google manages your sign-in security</ThemedText></View><MaterialIcons name="verified-user" size={21} color="#C88727" /></View>}
        </Section>

        <Section title="ACCOUNT MANAGEMENT" danger><Pressable onPress={() => { setDeletePassword(''); setDeleteFeedback(null); setDeleteVisible(true); }} style={styles.row}><View style={styles.rowCopy}><ThemedText style={styles.dangerTitle}>Delete Account</ThemedText><ThemedText style={styles.rowValue}>Permanently delete your profile and DoggyDex data</ThemedText></View><MaterialIcons name="delete-outline" size={23} color="#B42318" /></Pressable></Section>
      </ScrollView>
    </KeyboardAvoidingView>

    <Modal transparent visible={deleteVisible} animationType="fade" onRequestClose={() => !deleting && setDeleteVisible(false)}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}><View style={styles.modalCard}>
      <View style={styles.dangerIcon}><MaterialIcons name="warning-amber" size={28} color="#B42318" /></View><ThemedText style={styles.modalTitle}>Delete your account?</ThemedText><ThemedText style={styles.modalBody}>This permanently deletes your profile, progress, and account. This cannot be undone.</ThemedText>
      {hasPassword ? <PasswordInput placeholder="Current password" value={deletePassword} onChangeText={setDeletePassword} /> : <ThemedText style={styles.modalHint}>You may be asked to verify your Google sign-in.</ThemedText>}<Feedback value={deleteFeedback} />
      <View style={styles.modalActions}><Pressable disabled={deleting} onPress={() => setDeleteVisible(false)} style={styles.secondaryButton}><ThemedText style={styles.secondaryText}>Cancel</ThemedText></Pressable><Pressable disabled={deleting} onPress={confirmDelete} style={styles.deleteButton}>{deleting ? <ActivityIndicator color="#FFF" /> : <ThemedText style={styles.deleteText}>Delete permanently</ThemedText>}</Pressable></View>
    </View></KeyboardAvoidingView></Modal>
    {photoNotice ? <View pointerEvents="none" style={[styles.snackbar, { bottom: Math.max(insets.bottom + 16, 24) }]}><ThemedText style={styles.snackbarText}>{photoNotice}</ThemedText></View> : null}
  </ThemedView>;
}

function Section({ title, children, danger }) {
  return <View><ThemedText style={styles.sectionLabel}>{title}</ThemedText><View style={[styles.card, danger && styles.dangerCard]}>{children}</View></View>;
}

function Row({ label, value, onPress }) {
  return <Pressable onPress={onPress} style={styles.row}><View style={styles.rowCopy}><ThemedText style={styles.rowLabel}>{label}</ThemedText><ThemedText style={styles.rowValue}>{value}</ThemedText></View><MaterialIcons name="chevron-right" size={25} color="#8A7E72" /></Pressable>;
}

function PasswordInput(props) {
  return <TextInput {...props} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholderTextColor="#8B8178" style={styles.input} />;
}

function Actions({ onCancel, onSave, loading, saveLabel = 'Save' }) {
  return <View style={styles.actions}><Pressable onPress={onCancel} style={styles.secondaryButton}><ThemedText style={styles.secondaryText}>Cancel</ThemedText></Pressable><Pressable disabled={loading} onPress={onSave} style={styles.primaryButton}>{loading ? <ActivityIndicator color="#FFF" /> : <ThemedText style={styles.primaryText}>{saveLabel}</ThemedText>}</Pressable></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, backButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF8', ...DoggyDexTheme.shadow }, title: { color: DoggyDexTheme.colors.text, fontSize: 25, fontWeight: '900' }, headerSpacer: { width: 42 },
  identity: { alignItems: 'center', paddingVertical: 5 }, avatarRing: { width: 112, height: 112, borderRadius: 56, padding: 4, backgroundColor: '#FFF6E8', borderWidth: 2, borderColor: DoggyDexTheme.colors.primary, ...DoggyDexTheme.shadow }, avatar: { width: '100%', height: '100%', borderRadius: 52 }, avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F29032' }, avatarLetter: { color: '#FFF', fontSize: 40, fontWeight: '900' }, cameraBadge: { position: 'absolute', right: -1, bottom: 4, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#C76E1D', borderWidth: 3, borderColor: '#FFF6E8' }, identityName: { color: DoggyDexTheme.colors.text, fontSize: 22, fontWeight: '900', marginTop: 10 }, identityEmail: { color: DoggyDexTheme.colors.textSecondary, fontSize: 13, marginTop: 3 },
  sectionLabel: { color: '#6C5745', fontSize: 12, fontWeight: '900', letterSpacing: 1.1, marginLeft: 5, marginBottom: 7 }, card: { backgroundColor: '#FFFDF8', borderRadius: 20, borderWidth: 1, borderColor: '#E8DDCF', paddingHorizontal: 17, paddingVertical: 6, ...DoggyDexTheme.shadow }, row: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }, rowCopy: { flex: 1, minWidth: 0 }, rowLabel: { color: DoggyDexTheme.colors.text, fontSize: 15, fontWeight: '900' }, rowValue: { color: DoggyDexTheme.colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 3 }, rowHint: { color: '#9A6A3A', fontSize: 11, marginTop: 3, fontWeight: '700' }, divider: { height: 1, backgroundColor: '#E8DDCF' },
  editor: { gap: 10, paddingVertical: 14 }, editorTitle: { color: DoggyDexTheme.colors.text, fontSize: 16, fontWeight: '900' }, input: { minHeight: 48, borderWidth: 1, borderColor: '#DCCDBD', borderRadius: 12, backgroundColor: '#FFF', color: DoggyDexTheme.colors.text, paddingHorizontal: 14, fontSize: 15 }, actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9 }, primaryButton: { minWidth: 92, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: DoggyDexTheme.colors.primary, paddingHorizontal: 16 }, primaryText: { color: '#FFF', fontSize: 14, fontWeight: '900' }, secondaryButton: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1E8DC', paddingHorizontal: 16 }, secondaryText: { color: '#5F5044', fontSize: 14, fontWeight: '900' }, success: { color: '#2F6B45', fontSize: 12, lineHeight: 17, fontWeight: '800', marginTop: 6 }, error: { color: '#B42318', fontSize: 12, lineHeight: 17, fontWeight: '700', marginTop: 6 },
  connected: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12 }, googleBadge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF', borderWidth: 1, borderColor: '#DDD' }, googleText: { color: '#4285F4', fontSize: 18, fontWeight: '900' }, dangerCard: { borderColor: '#F0C8C3' }, dangerTitle: { color: '#B42318', fontSize: 15, fontWeight: '900' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(32,22,16,0.58)' }, modalCard: { width: '100%', maxWidth: 430, alignSelf: 'center', gap: 13, padding: 22, borderRadius: 22, backgroundColor: '#FFFDF8', ...DoggyDexTheme.shadow }, dangerIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FDE9E6' }, modalTitle: { color: DoggyDexTheme.colors.text, fontSize: 21, fontWeight: '900' }, modalBody: { color: DoggyDexTheme.colors.textSecondary, fontSize: 14, lineHeight: 21 }, modalHint: { color: '#7A6B5E', fontSize: 12 }, modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9 }, deleteButton: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#B42318', paddingHorizontal: 16 }, deleteText: { color: '#FFF', fontSize: 14, fontWeight: '900' },
  snackbar: { position: 'absolute', left: 20, right: 20, maxWidth: 520, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 13, borderRadius: 14, backgroundColor: '#3B3028', ...DoggyDexTheme.shadow }, snackbarText: { color: '#FFF', fontSize: 13, lineHeight: 18, fontWeight: '800', textAlign: 'center' },
});
