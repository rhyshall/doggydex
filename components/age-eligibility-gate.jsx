import { useRef, useState } from 'react';
import { ActivityIndicator, ImageBackground, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { classifyBirthDate } from '@/lib/audience-session';
import { refreshAccountAge, retryAccountAgeEntry, verifyAccountAge } from '@/lib/account-age';
import { logoutUserSession } from '@/lib/auth-session';

function PrivacyIcon({ lock = false }) {
  return <Svg width={lock ? 18 : 28} height={lock ? 18 : 28} viewBox="0 0 24 24"
    fill="none" stroke={lock ? '#786655' : '#B64B00'} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"
    accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexShrink: 0 }}>
    {lock ? <>
      <Rect x={5} y={10} width={14} height={11} rx={2} />
      <Path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </> : <>
      <Path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6L12 3Z" />
      <Path d="m8.5 11.5 2.5 2.5 4.5-5" />
    </>}
  </Svg>;
}

export function AgeEligibilityGate({ status, onRetry = refreshAccountAge }) {
  const [date, setDate] = useState({ year: '', month: '', day: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const inputs = useRef({});
  const fieldOrder = ['month', 'day', 'year'];
  function changeField(key, value, maxLength) {
    const digits = value.replace(/\D/g, '').slice(0, maxLength);
    setDate(previous => ({ ...previous, [key]: digits }));
    setError('');
    // Do not jump away when replacing an already-complete value to correct it.
    if (date[key].length < maxLength && digits.length === maxLength) {
      inputs.current[fieldOrder[fieldOrder.indexOf(key) + 1]]?.focus();
    }
  }
  async function load() {
    try { await onRetry(); }
    catch { setError('Could not load your account. Please try again.'); }
  }
  async function submit() {
    if (submitting.current) return;
    const missing = fieldOrder.find(key => !date[key] || (key === 'year' && date.year.length !== 4));
    if (missing) {
      setError('Enter your month, day and four-digit year.');
      inputs.current[missing]?.focus();
      return;
    }
    const year = Number(date.year), month = Number(date.month), day = Number(date.day);
    const enteredDate = new Date(year, month - 1, day);
    if (enteredDate.getFullYear() !== year || enteredDate.getMonth() !== month - 1 || enteredDate.getDate() !== day) {
      setError('Enter a valid date of birth. Check the month and day.');
      return;
    }
    if (enteredDate > new Date()) { setError('Your date of birth cannot be in the future.'); return; }
    if (!classifyBirthDate(date)) { setError('Enter a valid date of birth.'); return; }
    submitting.current = true;
    setBusy(true);
    setError('');
    const entered = date;
    setDate({ year: '', month: '', day: '' });
    try { await verifyAccountAge(entered); }
    catch { setError('We could not verify your age. Check your connection and try again.'); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <ImageBackground source={require('../img/background.jpg')} style={styles.screen}>
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.brand}>DoggyDex</Text>
            {status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading age check" color="#B64B00" /> : status === 'blocked' ? <>
              <Text accessibilityRole="header" style={styles.title}>Unable to continue</Text>
              <Text style={styles.body}>DoggyDex is available to players aged 13 and older.</Text>
              <Text style={styles.note}>For help with an existing account or a deletion request, a parent or guardian can contact doggydex.support@gmail.com.</Text>
              <Pressable accessibilityRole="button" style={styles.button} onPress={() => { setError(''); retryAccountAgeEntry(); }}><Text style={styles.buttonText}>Review Date of Birth</Text></Pressable>
            </> : status === 'error' ? <>
              <Text style={styles.body}>We couldn’t load the age check. Please try again.</Text>
              <Pressable accessibilityRole="button" style={styles.button} onPress={load}><Text style={styles.buttonText}>Retry</Text></Pressable>
            </> : <>
              <View style={styles.heading}>
                <View style={styles.shield}><PrivacyIcon /></View>
                <Text accessibilityRole="header" style={styles.title}>Age Verification</Text>
              </View>
              <Text style={styles.body}>Enter your date of birth to help us provide a safe, age-appropriate experience.</Text>
              <View style={styles.fields}>
                {[['month', 'Month', 'MM', 2], ['day', 'Day', 'DD', 2], ['year', 'Year', 'YYYY', 4]].map(([key, label, placeholder, maxLength]) => <View key={key} style={[styles.field, key === 'year' && styles.yearField]}>
                  <Text style={styles.label}>{label}</Text>
                  <TextInput ref={input => { inputs.current[key] = input; }} accessibilityLabel={label}
                    value={date[key]} placeholder={placeholder} placeholderTextColor="#786655"
                    keyboardType="number-pad" inputMode="numeric" maxLength={maxLength} autoComplete="off"
                    returnKeyType={key === 'year' ? 'done' : 'next'} submitBehavior={key === 'year' ? 'blurAndSubmit' : 'submit'}
                    style={styles.input} onChangeText={value => changeField(key, value, maxLength)}
                    onSubmitEditing={() => { if (key === 'year') void submit(); else inputs.current[fieldOrder[fieldOrder.indexOf(key) + 1]]?.focus(); }}
                    onKeyPress={({ nativeEvent }) => {
                      if (nativeEvent.key === 'Backspace' && !date[key]) inputs.current[fieldOrder[fieldOrder.indexOf(key) - 1]]?.focus();
                    }} />
                </View>)}
              </View>
              {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
              <Pressable accessibilityRole="button" disabled={busy} style={({ pressed }) => [styles.button, (pressed || busy) && { opacity: 0.8 }]} onPress={submit}><Text style={styles.buttonText}>{busy ? 'Checking...' : 'Continue'}</Text></Pressable>
              <View style={styles.privacy}>
                <View style={styles.lock}><PrivacyIcon lock /></View>
                <Text style={[styles.note, styles.privacyText]}>Your date of birth is not stored. Only your eligibility and age category are saved to your account to protect your privacy, including how ads are handled. You won&apos;t need to complete this check again.</Text>
              </View>
            </>}
            {error && ['blocked', 'error'].includes(status) ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
            {status !== 'loading' && <Pressable accessibilityRole="button" disabled={busy} style={({ pressed }) => [styles.signOut, (pressed || busy) && { opacity: 0.6 }]} onPress={() => { void logoutUserSession().catch(() => setError('Could not sign out. Please try again.')); }}><Text style={styles.signOutText}>Sign out</Text></Pressable>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </ImageBackground>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48 },
  card: { width: '100%', maxWidth: 460, alignSelf: 'center', borderRadius: 24, padding: 20, gap: 12, backgroundColor: '#FFF6E8' },
  brand: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: '#B64B00', textAlign: 'center' },
  heading: { alignItems: 'center', gap: 6 },
  shield: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFE8CC', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '600', color: '#2F251F', textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 24, color: '#604D3E', textAlign: 'center' },
  note: { fontSize: 13, lineHeight: 20, color: '#604D3E' },
  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 4 },
  lock: { paddingTop: 2 },
  privacyText: { flex: 1, minWidth: 0 },
  signOut: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
  signOutText: { fontSize: 14, lineHeight: 20, color: '#786655', textAlign: 'center' },
  fields: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  field: { flex: 1, minWidth: 64, gap: 6 },
  yearField: { flex: 1.3, minWidth: 84 },
  label: { fontSize: 14, lineHeight: 20, color: '#604D3E' },
  input: { minHeight: 52, borderWidth: 1, borderColor: '#AD9075', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 12, fontSize: 18, textAlign: 'center', color: '#2F251F', backgroundColor: '#FFFDF7' },
  button: { minHeight: 50, justifyContent: 'center', padding: 12, borderRadius: 14, backgroundColor: '#B64B00' },
  buttonText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: '#FFF', textAlign: 'center' },
  error: { fontSize: 14, lineHeight: 21, color: '#A52A20' },
});
