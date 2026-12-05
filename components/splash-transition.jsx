import { Image } from 'expo-image';
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { Animated, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

const SPLASH_IMAGE = require('../img/doggydex_splash_artwork.png');
const SPLASH_TAGLINE = 'Exploring the world, one breed at a time.';
const SplashContext = createContext(null);

// This host lives above both navigation and the account/configuration gates.
// Request owners can unmount without replacing the image or restarting dots.
export function SplashProvider({ children }) {
  const [state, setState] = useState({ requests: new Map(), last: {} });
  const update = useCallback((id, request) => {
    setState(previous => {
      const requests = new Map(previous.requests);
      if (request) requests.set(id, request); else requests.delete(id);
      const current = [...requests.values()].at(-1);
      return { requests, last: current || previous.last };
    });
  }, []);
  const current = [...state.requests.values()].at(-1);
  const visible = Boolean(current);
  const [presented, setPresented] = useState(false);
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  useLayoutEffect(() => {
    if (visible) { opacity.setValue(1); setPresented(true); return; }
    // Blur/unmount and destination focus/readiness can arrive in separate
    // commits. Keep the cover opaque until those commits have painted, so a
    // new request does not reverse a fade and flash the underlying route.
    let animation;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        animation = Animated.timing(opacity, {
          toValue: 0, duration: reducedMotion === false ? 220 : 0, useNativeDriver: true,
        });
        animation.start(({ finished }) => { if (finished) setPresented(false); });
      });
    });
    return () => { cancelAnimationFrame(frame); animation?.stop(); };
  }, [visible, opacity, reducedMotion]);
  return <SplashContext.Provider value={update}>
    <View style={styles.container}>
      {children}
      <Animated.View pointerEvents={visible || presented ? 'auto' : 'none'} accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'} style={[styles.overlay, { opacity }]}>
        <SplashSurface {...(current || state.last)} animating={visible || presented} />
      </Animated.View>
    </View>
  </SplashContext.Provider>;
}

function SplashRequest({ visible = true, overlay = false, loading = true, message }) {
  const update = useContext(SplashContext);
  const navigation = useContext(NavigationContext);
  const id = useRef({}).current;
  useLayoutEffect(() => {
    const sync = () => update(id, visible && (!navigation || navigation.isFocused()) ? { loading, message } : null);
    sync();
    const focus = navigation?.addListener('focus', sync);
    const blur = navigation?.addListener('blur', () => update(id, null));
    return () => { focus?.(); blur?.(); update(id, null); };
  }, [id, update, navigation, visible, loading, message]);
  return overlay ? null : <View style={styles.placeholder} />;
}

export function SplashTransition(props) {
  const shared = useContext(SplashContext);
  return shared ? <SplashRequest {...props} /> : <SplashSurface {...props} />;
}

const SplashArtwork = memo(function SplashArtwork() {
  return <Image source={SPLASH_IMAGE} style={StyleSheet.absoluteFillObject} contentFit="cover" contentPosition="center" transition={0} />;
});

function SplashSurface({ overlay = false, loading = true, message = 'Getting DoggyDex ready...', animating = true }) {
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const caption = loading ? message : SPLASH_TAGLINE;
  const dotAnimations = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;
  const dots = useMemo(() => dotAnimations.map(value => ({
    opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
    transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.25] }) }],
  })), [dotAnimations]);

  useEffect(() => {
    if (reducedMotion !== false || !animating) return;
    const animation = Animated.loop(
      Animated.stagger(
        160,
        dotAnimations.map((value) => Animated.sequence([
          Animated.timing(value, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration: 320,
            useNativeDriver: true,
          }),
        ]))
      )
    );

    animation.start();
    return () => animation.stop();
  }, [dotAnimations, reducedMotion, animating]);

  return (
    <View
      accessibilityLabel={`DoggyDex. ${caption}`}
      accessibilityState={{ busy: loading }}
      style={[styles.container, overlay && styles.overlay]}
    >
      <SplashArtwork />
      <View pointerEvents="none" style={styles.softBrandWash} />
      <View pointerEvents="none" style={[styles.footer, {
        bottom: Math.max(insets.bottom + 12, height * 0.05),
        left: insets.left + 24, right: insets.right + 24,
      }]}>
      <View style={styles.captionSlot}>
        <Text accessibilityLiveRegion="polite" numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.loadingMessage}>{caption}</Text>
      </View>
      <View pointerEvents="none" style={styles.loadingDots}>
        {dots.map((dotStyle, index) => (
          <Animated.View
            key={index}
            style={[
              styles.loadingDot,
              dotStyle,
            ]}
          />
        ))}
      </View>
      </View>
    </View>
  );
}

// Keep the branded surface mounted until the destination has rendered, then
// reveal it without adding an artificial minimum wait to fast sign-ins.
export function SplashHandoff(props) {
  const shared = useContext(SplashContext);
  return shared ? <SplashRequest {...props} overlay /> : <LocalSplashHandoff {...props} />;
}

function LocalSplashHandoff({ visible, message, loading = true }) {
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (visible) {
      opacity.setValue(1);
      setMounted(true);
      return;
    }
    if (reducedMotion === null) return;
    const animation = Animated.timing(opacity, {
      toValue: 0, duration: reducedMotion ? 0 : 220, useNativeDriver: true,
    });
    animation.start(({ finished }) => { if (finished) setMounted(false); });
    return () => animation.stop();
  }, [visible, reducedMotion, opacity]);
  if (!visible && !mounted) return null;
  return <Animated.View style={[styles.overlay, { opacity: visible ? 1 : opacity }]}>
    <SplashTransition message={message} loading={loading} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  placeholder: { flex: 1 },
  container: {
    flex: 1,
    width: '100%',
    backgroundColor: '#160800',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 10000,
    elevation: 10000,
  },
  softBrandWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 246, 232, 0.10)',
  },
  footer: {
    position: 'absolute',
    alignItems: 'center',
    gap: 14,
  },
  captionSlot: {
    height: 58,
    width: '100%',
    justifyContent: 'center',
  },
  loadingDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingMessage: {
    textAlign: 'center', color: '#FFF6E8', fontSize: 15, lineHeight: 22, fontWeight: '600',
    textShadowColor: '#160800', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  loadingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FF9F1C',
    shadowColor: '#FF9F1C',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 7,
    elevation: 6,
  },
});
