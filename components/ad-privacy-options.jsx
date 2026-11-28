import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { getAdConsentState, subscribeAdConsent, showAdPrivacyOptions } from '@/lib/interstitial-ads';
import { ThemedText } from './themed-text';

export function AdPrivacyOptions() {
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(getAdConsentState);
  const focused = useIsFocused();
  const available = useRef(focused);
  const mounted = useRef(true);
  available.current = focused;
  useEffect(() => {
    mounted.current = true;
    return () => { available.current = false; mounted.current = false; };
  }, []);
  useEffect(() => {
    const unsubscribe = subscribeAdConsent(setConsent);
    setConsent(getAdConsentState());
    return unsubscribe;
  }, []);
  if (Platform.OS !== 'android' || !consent.required) return null;
  return <View style={{ gap: 10 }}>
    <ThemedText accessibilityRole="header" style={{ fontWeight: '800', letterSpacing: 1, color: '#2F251F' }}>PRIVACY &amp; ADVERTISING</ThemedText>
    <Pressable accessibilityRole="button" disabled={busy || consent.busy}
    accessibilityState={{ disabled: busy || consent.busy }}
    style={{ padding: 16, borderRadius: 12, backgroundColor: '#FFF6E8' }}
    onPress={async () => {
      if (busy) return;
      setBusy(true);
      try {
        const shown = await showAdPrivacyOptions(() => available.current);
        if (!shown && available.current) Alert.alert('Ad privacy', 'Ad privacy options are unavailable right now. Please try again later.');
      } catch {
        if (available.current) Alert.alert('Ad privacy', 'Could not load your privacy options. Please try again later.');
      } finally { if (mounted.current) setBusy(false); }
    }}>
    <ThemedText style={{ fontWeight: '700' }}>{busy ? 'Loading privacy options…' : 'Manage Ad Consent'}</ThemedText>
    <ThemedText>Review available advertising consent options.</ThemedText>
  </Pressable></View>;
}
