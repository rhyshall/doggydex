import { DoggyDexHeader } from '@/components/doggydex-header';
import { SplashTransition } from '@/components/splash-transition';
import { PlayerWelcome } from '@/components/player-onboarding';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { auth } from '@/lib/firebase-services';
import { getUsernameValidationError, INVALID_USERNAME_ERROR_CODE } from '@/lib/username-validation';
import { loadTrainerPathCatalog } from '@/lib/trainer-path-store';
import { requiresEmailVerification } from '@/lib/email-verification';
import {
  getUserProfileUsername,
  hasUsername,
  isUsernameAvailable,
  setUserProfileUsername,
  upsertUserProfile,
  USERNAME_TAKEN_ERROR_CODE,
  initializeUserOnboarding,
  claimUserTutorial,
} from '@/lib/user-store';
import { shouldOfferGuidedTutorial } from '@/lib/onboarding-rules';
import { startLobbyMusic, playTouchSound } from '@/lib/audio-manager';
import { DoggyDexTheme } from '@/constants/theme';
import { Feather } from '@expo/vector-icons';
import * as Font from 'expo-font';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { onAuthStateChanged, updateProfile } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const PAW_FOCUS_COLOR = DoggyDexTheme.colors.primary;
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 25;
const APP_FONT_FAMILY = Platform.select({
  web: '"Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  ios: 'System',
  android: 'sans-serif',
  default: undefined,
});

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function sanitizeUsernameInput(value) {
  return String(value || '')
    .trim()
    .slice(0, USERNAME_MAX_LENGTH);
}

function sanitizeUsernameDraft(value) {
  return String(value || '')
    .slice(0, USERNAME_MAX_LENGTH);
}

function getUsernameSaveErrorMessage(saveError) {
  const code = saveError?.code;
  if (code === INVALID_USERNAME_ERROR_CODE) return saveError.message;
  const message =
    typeof saveError?.message === 'string'
      ? saveError.message.toLowerCase()
      : '';

  if (code === USERNAME_TAKEN_ERROR_CODE || message.includes('already taken')) {
    return 'That Trainer Name is already taken. Try another one.';
  }

  if (
    code === 'permission-denied' ||
    code === 'firestore/permission-denied' ||
    code === 'unauthenticated' ||
    message.includes('permission') ||
    message.includes('insufficient')
  ) {
    return 'Could not save due to permissions. Please sign out and sign in again.';
  }

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    message.includes('network') ||
    message.includes('offline')
  ) {
    return 'Network issue while saving Trainer Name. Please try again.';
  }

  return 'Could not save your Trainer Name. Please try again.';
}

export default function UsernameSetupScreen({ preparedUserId = null, interactive = true, onReady, onPreparationError }) {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const scrollRef = useRef(null);
  const [restingLayout, setRestingLayout] = useState(null);
  const [logoReady, setLogoReady] = useState(false);
  const [mascotReady, setMascotReady] = useState(false);
  const [fontReady, setFontReady] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const [presentationReady, setPresentationReady] = useState(false);
  const [preparationError, setPreparationError] = useState(false);
  const restingScreenHeight = restingLayout?.screenHeight ?? height;
  const compact = restingScreenHeight < 640;

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => {
        if (Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation?.(event);
        setKeyboardVisible(true);
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      (event) => {
        if (Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation?.(event);
        setKeyboardVisible(false);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      },
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // The welcome screen has already verified this exact user's profile.
  const [checkedUserId, setCheckedUserId] = useState(() =>
    preparedUserId && preparedUserId === auth.currentUser?.uid && !requiresEmailVerification(auth.currentUser)
      ? preparedUserId : null);
  const checkedAuth = Boolean(checkedUserId && checkedUserId === auth.currentUser?.uid);
  const [username, setUsername] = useState('');
  const [focusedField, setFocusedField] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [welcomeName, setWelcomeName] = useState(null);
  const leavingWelcome = useRef(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [usernameAvailability, setUsernameAvailability] = useState('idle');
  const [hasReachedMinLengthOnce, setHasReachedMinLengthOnce] = useState(false);
  const authCheckIdRef = useRef(0);

  useEffect(() => {
    let isActive = true;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const authCheckId = authCheckIdRef.current + 1;
      authCheckIdRef.current = authCheckId;
      const isCurrentAuthCheck = () =>
        isActive &&
        authCheckIdRef.current === authCheckId &&
        auth.currentUser?.uid === firebaseUser?.uid;

      if (!isActive) {
        return;
      }

      if (!firebaseUser) {
        setCheckedUserId(null);
        return;
      }

      if (requiresEmailVerification(firebaseUser)) {
        setCheckedUserId(null);
        // The root Stack.Protected guard owns verification navigation.
        return;
      }

      if (preparedUserId === firebaseUser.uid) {
        setCheckedUserId(firebaseUser.uid);
        return;
      }

      setCheckedUserId(null);

      try {
        await upsertUserProfile(firebaseUser);
      } catch (profileError) {
        console.warn('Failed to sync user profile', profileError);
      }

      if (!isCurrentAuthCheck()) {
        return;
      }

      try {
        const storedUsername = await getUserProfileUsername(firebaseUser.uid);

        if (!isCurrentAuthCheck()) {
          return;
        }

        if (hasUsername(storedUsername)) {
          router.replace('/');
          return;
        }
      } catch (usernameCheckError) {
        console.warn(
          'Failed to check username requirement',
          usernameCheckError,
        );
        if (isCurrentAuthCheck()) {
          router.replace('/');
        }
        return;
      }

      if (isCurrentAuthCheck()) {
        setCheckedUserId(firebaseUser.uid);
      }
    });

    return () => {
      isActive = false;
      authCheckIdRef.current += 1;
      unsubscribe();
    };
  }, [router, preparedUserId]);

  useEffect(() => {
    let active = true;
    Font.loadAsync(Feather.font).then(() => {
      if (active) setFontReady(true);
    }).catch(() => { if (active) setPreparationError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (preparationError) onPreparationError?.();
  }, [preparationError, onPreparationError]);

  useEffect(() => {
    if (!checkedAuth || !logoReady || !mascotReady || !fontReady || !cardReady || !restingLayout || preparationError) return undefined;
    // Measure and paint the resting layout while hidden before revealing it.
    let paintedFrame;
    const layoutFrame = requestAnimationFrame(() => {
      paintedFrame = requestAnimationFrame(() => {
        setPresentationReady(true);
        onReady?.();
      });
    });
    return () => { cancelAnimationFrame(layoutFrame); if (paintedFrame) cancelAnimationFrame(paintedFrame); };
  }, [checkedAuth, logoReady, mascotReady, fontReady, cardReady, restingLayout, preparationError, onReady]);

  function handleUsernameChange(value) {
    const rawValue = String(value || '');
    const draftValue =
      /^\s+$/.test(rawValue) && username ? `${username}${rawValue}` : rawValue;
    const sanitizedUsername = sanitizeUsernameDraft(draftValue);

    setErrorMessage(
      /\s/.test(sanitizedUsername) ? 'Trainer Name cannot contain spaces.' : null,
    );
    setUsername(sanitizedUsername);

    if (
      !hasReachedMinLengthOnce &&
      sanitizeUsernameInput(sanitizedUsername).length >= USERNAME_MIN_LENGTH
    ) {
      setHasReachedMinLengthOnce(true);
    }
  }

  const normalizedUsername = normalizeUsername(sanitizeUsernameInput(username));
  const usernameHasSpaces = /\s/.test(username);
  const usernameValidationError = getUsernameValidationError(username);
  const isValidUsername =
    !usernameHasSpaces &&
    !usernameValidationError &&
    hasUsername(normalizedUsername) &&
    normalizedUsername.length >= USERNAME_MIN_LENGTH;

  useEffect(() => {
    if (!checkedAuth) {
      return undefined;
    }

    if (!isValidUsername) {
      setUsernameAvailability('idle');
      return undefined;
    }

    let isActive = true;

    const timeoutId = setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(
          normalizedUsername,
          auth.currentUser?.uid ?? null,
        );

        if (!isActive) {
          return;
        }

        if (available === true) {
          setUsernameAvailability('available');
          return;
        }

        if (available === false) {
          setUsernameAvailability('taken');
          return;
        }
      } catch (availabilityError) {
        if (!isActive) {
          return;
        }

        console.warn(
          'Failed to check username availability',
          availabilityError,
        );
      }
    }, 250);

    return () => {
      isActive = false;
      clearTimeout(timeoutId);
    };
  }, [checkedAuth, isValidUsername, normalizedUsername]);

  useEffect(() => {
    if (checkedUserId && checkedUserId === auth.currentUser?.uid) {
      // Public breed data only: warm the next screen while the player types.
      void loadTrainerPathCatalog().catch(() => {});
    }
  }, [checkedUserId]);

  async function handleSaveUsername() {
    setErrorMessage(null);
    const validationError = getUsernameValidationError(username);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const currentUser = auth.currentUser;

    if (!currentUser) {
      return;
    }

    const normalizedUsername = normalizeUsername(
      sanitizeUsernameInput(username),
    );

    if (!hasUsername(normalizedUsername)) {
      setErrorMessage('Enter a Trainer Name to continue');
      return;
    }

    if (normalizedUsername.length < USERNAME_MIN_LENGTH) {
      setErrorMessage(
        `Trainer Name must be at least ${USERNAME_MIN_LENGTH} characters long`,
      );
      return;
    }

    Keyboard.dismiss();
    setIsSaving(true);

    try {
      const savedUsername = await setUserProfileUsername(
        currentUser,
        normalizedUsername,
      );

      // The unique Trainer Name is already committed in Firestore. Auth's
      // display-name mirror is best-effort and must not hold up onboarding.
      void updateProfile(currentUser, { displayName: savedUsername }).catch(profileUpdateError => {
        console.warn('Failed to update Firebase auth display name', profileUpdateError);
      });

      // Keep the shared loading screen visible until onboarding is ready.
      const onboarding = await initializeUserOnboarding(currentUser).catch(() => null);
      if (auth.currentUser?.uid !== currentUser.uid) return;
      if (onboarding?.firstDiscoveryVersion === 3) { setIsNavigating(true); router.replace('/first-discovery'); return; }
      if (shouldOfferGuidedTutorial(onboarding) && !onboarding.hasSeenWelcome) {
        const claimed = await claimUserTutorial(currentUser.uid, 'hasSeenWelcome').catch(() => false);
        if (auth.currentUser?.uid !== currentUser.uid) return;
        if (claimed) { setWelcomeName(savedUsername); return; }
      }
      setIsNavigating(true);
      router.replace('/');
    } catch (saveError) {
      setIsNavigating(false);
      console.warn('Failed to save username', saveError);
      setErrorMessage(getUsernameSaveErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  }

  const canContinue =
    !isSaving && isValidUsername && usernameAvailability === 'available';

  useEffect(() => {
    if (checkedAuth && presentationReady && interactive) void startLobbyMusic();
  }, [checkedAuth, presentationReady, interactive]);

  if (isSaving || isNavigating) return <SplashTransition />;

  return (
    <ThemedView style={styles.container}>
      <PlayerWelcome visible={Boolean(welcomeName)} username={welcomeName || ''}
        onStart={() => {
          if (leavingWelcome.current) return;
          leavingWelcome.current = true;
          playTouchSound();
          router.replace('/quiz?mode=tutorial');
        }}
        onExplore={() => {
          if (leavingWelcome.current) return;
          leavingWelcome.current = true;
          playTouchSound();
          router.replace('/');
        }} />
      {!onReady && !presentationReady ? <View style={styles.preparing}>
        {preparationError ? <ThemedText style={styles.errorText}>Could not load setup. Please reopen this screen to retry.</ThemedText> : <ActivityIndicator accessibilityLabel="Preparing Trainer Name setup" color={DoggyDexTheme.colors.primary} />}
      </View> : null}
      <KeyboardAvoidingView
        style={[styles.keyboardContainer, { opacity: presentationReady && checkedAuth ? 1 : 0 }]}
        pointerEvents={presentationReady && checkedAuth && interactive ? 'auto' : 'none'}
        accessibilityElementsHidden={!presentationReady || !checkedAuth || !interactive}
        importantForAccessibility={presentationReady && checkedAuth && interactive ? 'auto' : 'no-hide-descendants'}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          onContentSizeChange={() => {
            if (keyboardVisible) scrollRef.current?.scrollToEnd({ animated: false });
          }}
          onLayout={({ nativeEvent }) => {
            if (keyboardVisible) {
              scrollRef.current?.scrollToEnd({ animated: false });
              return;
            }
            // Retain resting proportions without imposing them while typing.
            if (focusedField === 'username') return;
            const viewportHeight = nativeEvent.layout.height;
            setRestingLayout((current) =>
              current?.viewportHeight === viewportHeight && current?.screenHeight === height
                ? current
                : { viewportHeight, screenHeight: height },
            );
          }}
          contentContainerStyle={[
            styles.scrollContent,
            {
              minHeight: keyboardVisible ? undefined : restingLayout?.viewportHeight,
              // flexGrow centers the whole composition in the keyboard-adjusted
              // viewport, while taller content keeps its natural scroll height.
              justifyContent: 'center',
              paddingTop: keyboardVisible ? insets.top + 24 : Math.max(insets.top, 16),
              // Extra bottom space lifts the centered composition by 6% while
              // keeping it within the safe area when vertical space is tight.
              paddingBottom:
                keyboardVisible ? 24 : Math.max(insets.bottom, 16) + restingScreenHeight * 0.12,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={
            Platform.OS === 'ios' ? 'interactive' : 'on-drag'
          }
          showsVerticalScrollIndicator={false}
        >
          <View onLayout={() => setCardReady(true)} style={[styles.cardWrap, compact && styles.cardWrapCompact, keyboardVisible && styles.cardWrapTyping]}>
            <View
              style={[
                styles.gateContainer,
                compact && styles.gateContainerCompact,
                keyboardVisible && styles.gateContainerTyping,
              ]}
            >
              <DoggyDexHeader
                onDisplay={() => setLogoReady(true)}
                onError={() => setPreparationError(true)}
                style={[styles.authLogo, keyboardVisible && styles.authLogoTyping]}
                imageStyle={[
                  styles.logoImage,
                  compact && styles.logoImageCompact,
                  keyboardVisible && styles.logoImageTyping,
                ]}
              />

              <ThemedText
                accessibilityRole="header"
                style={[styles.gateText, compact && styles.gateTextCompact]}
              >
                Create your Trainer Name
              </ThemedText>
              <ThemedText style={[styles.subtitleText, keyboardVisible && styles.subtitleTyping]}>
                This is how other players will see you
              </ThemedText>

              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'username' && styles.inputFocused,
                ]}
              >
                <Feather
                  name="user"
                  size={19}
                  color={
                    focusedField === 'username' ? PAW_FOCUS_COLOR : '#9B8069'
                  }
                  accessible={false}
                />
                <TextInput
                  accessibilityLabel="Trainer Name"
                  value={username}
                  onChangeText={handleUsernameChange}
                  placeholder="Trainer Name"
                  placeholderTextColor="#998777"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus={false}
                  editable={presentationReady && checkedAuth && interactive && !isSaving}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() => {
                    setUsername((current) => sanitizeUsernameInput(current));
                    setErrorMessage(null);
                    setFocusedField((prev) =>
                      prev === 'username' ? null : prev,
                    );
                  }}
                  style={styles.input}
                />
              </View>

              {!isValidUsername && hasReachedMinLengthOnce ? (
                <ThemedText
                  style={[
                    styles.usernameStatusText,
                    styles.usernameStatusWarning,
                  ]}
                >
                  {usernameValidationError}
                </ThemedText>
              ) : null}

              {isValidUsername && usernameAvailability === 'available' ? (
                <ThemedText
                  style={[
                    styles.usernameStatusText,
                    styles.usernameStatusAvailable,
                  ]}
                >
                  ✅ Trainer Name available
                </ThemedText>
              ) : null}

              {isValidUsername && usernameAvailability === 'taken' ? (
                <ThemedText
                  style={[
                    styles.usernameStatusText,
                    styles.usernameStatusTaken,
                  ]}
                >
                  ❌ Trainer Name already taken
                </ThemedText>
              ) : null}

              {errorMessage ? (
                <ThemedText style={styles.errorText}>{errorMessage}</ThemedText>
              ) : null}

              <View style={[styles.actions, keyboardVisible && styles.actionsTyping]}>
                <Pressable
                  style={({ hovered, pressed }) => [
                    styles.actionButton,
                    styles.primaryButton,
                    !canContinue && styles.primaryButtonDisabled,
                    canContinue &&
                      (hovered || pressed) &&
                      styles.primaryButtonHover,
                    canContinue && pressed && styles.buttonPressed,
                  ]}
                  disabled={!canContinue}
                  accessibilityRole="button"
                  accessibilityState={{
                    disabled: !canContinue,
                    busy: isSaving,
                  }}
                  onPress={handleSaveUsername}
                >
                  <ThemedText
                    type="subtitle"
                    style={[
                      styles.buttonLabel,
                      styles.primaryButtonLabel,
                      !canContinue && styles.disabledButtonLabel,
                    ]}
                  >
                    {isSaving ? 'Saving...' : 'Continue'}
                  </ThemedText>
                  {canContinue ? (
                    <Feather
                      name="chevron-right"
                      size={19}
                      color="#FFFFFF"
                      accessible={false}
                    />
                  ) : null}
                </Pressable>
              </View>
            </View>
            <Image
              source={require('../assets/images/username-mascot.png')}
              onDisplay={() => setMascotReady(true)}
              onError={() => setPreparationError(true)}
              transition={0}
              contentFit="contain"
              style={[styles.mascot, compact && styles.mascotCompact, keyboardVisible && styles.mascotTyping]}
              pointerEvents="none"
              accessible={false}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  keyboardContainer: { flex: 1 },
  preparing: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  scrollView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingTop: 94,
  },
  cardWrapCompact: { paddingTop: 66 },
  cardWrapTyping: { paddingTop: 48 },
  mascotTyping: { width: 64, height: 64 },
  logoImageTyping: { width: 160, maxWidth: '100%', height: undefined, aspectRatio: 1.67 },
  authLogoTyping: { marginBottom: 8 },
  gateContainerTyping: { paddingTop: 12, paddingBottom: 16 },
  subtitleTyping: { marginBottom: 14 },
  actionsTyping: { marginTop: 14 },
  mascot: {
    position: 'absolute',
    width: 116,
    height: 116,
    top: 0,
    alignSelf: 'center',
  },
  mascotCompact: { width: 84, height: 84 },
  logoImage: {
    width: '100%',
    maxWidth: 378,
    height: undefined,
    aspectRatio: 1.67,
    borderRadius: 0,
  },
  logoImageCompact: {
    width: 230,
    maxWidth: '100%',
    height: 138,
    aspectRatio: undefined,
  },
  gateContainer: {
    flexGrow: 0,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    borderRadius: 32,
    borderWidth: 1,
    borderColor: '#EBC79F',
    backgroundColor: 'rgba(255,246,232,0.96)',
    paddingTop: 20,
    paddingBottom: 28,
    paddingHorizontal: 22,
    shadowColor: '#614127',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.13,
    shadowRadius: 22,
    elevation: 4,
  },
  gateContainerCompact: { paddingTop: 14, paddingBottom: 20 },
  authLogo: { marginTop: 0, marginBottom: 22 },
  gateText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 0,
    marginBottom: 8,
    textAlign: 'center',
    color: '#64371F',
    width: '100%',
    maxWidth: 340,
  },
  gateTextCompact: { fontSize: 25, lineHeight: 30 },
  subtitleText: {
    fontFamily: APP_FONT_FAMILY,
    width: '100%',
    maxWidth: 340,
    marginBottom: 26,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    textAlign: 'center',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    maxWidth: 340,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
    backgroundColor: DoggyDexTheme.colors.surface,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  input: {
    fontFamily: APP_FONT_FAMILY,
    flex: 1,
    minWidth: 0,
    color: DoggyDexTheme.colors.text,
    paddingVertical: 14,
    fontSize: 16,
    lineHeight: 22,
    ...(Platform.OS === 'web'
      ? {
          outlineStyle: 'none',
          outlineWidth: 0,
        }
      : null),
  },
  inputFocused: {
    borderColor: PAW_FOCUS_COLOR,
  },
  usernameStatusText: {
    width: '100%',
    maxWidth: 340,
    marginTop: 8,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    textAlign: 'left',
  },
  usernameStatusAvailable: {
    color: '#337448',
  },
  usernameStatusTaken: {
    color: '#B43C35',
  },
  usernameStatusWarning: {
    color: '#B43C35',
  },
  actions: {
    marginTop: 24,
    gap: 10,
    alignItems: 'stretch',
    width: '100%',
    maxWidth: 340,
  },
  actionButton: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 52,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  primaryButton: {
    backgroundColor: '#D95A08',
    borderWidth: 1,
    borderColor: '#CD5305',
    shadowColor: '#A84A14',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryButtonDisabled: {
    backgroundColor: '#E7D8C8',
    borderColor: '#E1CEBA',
    shadowOpacity: 0,
    elevation: 0,
  },
  primaryButtonHover: {
    backgroundColor: '#C94E04',
    borderColor: '#BD4704',
  },
  buttonPressed: {
    transform: [{ scale: 0.98 }],
  },
  buttonLabel: {
    fontWeight: '600',
    textAlign: 'center',
  },
  disabledButtonLabel: { color: '#826B57' },
  primaryButtonLabel: {
    color: '#FFFFFF',
    fontSize: Platform.select({ web: 18, default: 16 }),
    lineHeight: Platform.select({ web: 24, default: 22 }),
    letterSpacing: 0.15,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 12,
    width: '100%',
    maxWidth: 340,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FDA29B',
    backgroundColor: '#FEF3F2',
    color: '#B42318',
    fontWeight: '600',
    textAlign: 'center',
  },
});
