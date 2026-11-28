import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { ThemedText } from './themed-text';
import { getAccountAge, subscribeAccountAge } from '@/lib/account-age';
import { getTeenAdvertisingChoice, setTeenAdvertisingChoice } from '@/lib/advertising-permission';

export function TeenAdvertisingOptions() {
  const [account, setAccount] = useState(getAccountAge);
  const [enabled, setEnabled] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const revision = useRef(0), pending = useRef(false);
  useEffect(() => subscribeAccountAge(setAccount), []);
  useEffect(() => {
    let active = true;
    const attempt = ++revision.current;
    setEnabled(false); setError('');
    if (Platform.OS === 'android' && account.status === 'ready' && account.audience === 'teen') {
      getTeenAdvertisingChoice().then(value => { if (active && attempt === revision.current) setEnabled(value); })
        .catch(() => { if (active && attempt === revision.current) setError('Connect to review your saved advertising choice.'); });
    }
    return () => { active = false; };
  }, [account]);
  if (Platform.OS !== 'android' || account.status !== 'ready' || account.audience !== 'teen') return null;
  async function choose(next) {
    if (pending.current) return;
    pending.current = true; revision.current++;
    setBusy(true); setError('');
    const uid = account.uid;
    try {
      await setTeenAdvertisingChoice(next);
      if (getAccountAge().uid === uid) setEnabled(next);
    } catch {
      if (getAccountAge().uid === uid) {
        setEnabled(false);
        setError('Ads are off on this device for this session. Connect and try again to save your choice to your account.');
      }
    } finally { pending.current = false; setBusy(false); }
  }
  return <View style={{ gap: 10, padding: 16, borderRadius: 12, backgroundColor: '#FFF6E8' }}>
    <ThemedText accessibilityRole="header" style={{ fontWeight: '800', color: '#2F251F' }}>OPTIONAL ADVERTISING</ThemedText>
    <ThemedText>You can allow occasional age-appropriate ads after quizzes. They are never personalized to your interests. Your progress and rewards are the same if you keep ads off.</ThemedText>
    <ThemedText>If you allow ads, Cloudflare uses your network connection to estimate your country and province or state. Google processes technical information such as your IP address, device information and ad activity to deliver restricted ads, report performance and prevent fraud. We do not send your trainer name or quiz answers to Google for ads.</ThemedText>
    <ThemedText>Ads are available only in reviewed regions of Canada and the United States. No precise location permission is requested. You can withdraw this choice here at any time.</ThemedText>
    <ThemedText>Current choice: {enabled ? 'Restricted ads allowed where permitted' : 'Ads off'}</ThemedText>
    {[['Allow restricted ads', true], ['Keep ads off', false]].map(([label, value]) => <Pressable key={label} accessibilityRole="button"
      disabled={busy} style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#AD9075' }} onPress={() => choose(value)}>
      <ThemedText style={{ fontWeight: '700' }}>{label}</ThemedText>
    </Pressable>)}
    {error ? <ThemedText accessibilityRole="alert">{error}</ThemedText> : null}
  </View>;
}
