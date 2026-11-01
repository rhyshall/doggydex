import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { auth } from '@/lib/firebase-services';
import { MaterialIcons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import appConfig from '../app.json';

const DOGGYDEX_LOGO = require('../img/doggydex.png');
const CREATOR_PHOTO = require('../img/me.jpg');
const SUPPORT_EMAIL = 'doggydex.support@gmail.com';

export default function AboutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version || appConfig.expo.version;
  const [linkError, setLinkError] = useState('');
  const openLink = async (url, errorMessage) => {
    setLinkError('');
    try { await Linking.openURL(url); }
    catch { setLinkError(errorMessage); }
  };
  const emailSupport = (bugReport = false) => {
    const body = `Issue description:\n\nSteps to reproduce:\n1. \n2. \n\nDevice: ${Platform.OS} ${Platform.Version ?? ''}\nApp version: ${version}\n`;
    const query = bugReport ? `?subject=${encodeURIComponent('DoggyDex Bug Report')}&body=${encodeURIComponent(body)}` : '';
    void openLink(`mailto:${SUPPORT_EMAIL}${query}`, `Couldn't open an email app. You can email us at ${SUPPORT_EMAIL}.`);
  };

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) router.replace('/doggydex');
  }), [router]);

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top + 14, 28),
            paddingBottom: Math.max(insets.bottom + 24, 32),
            paddingLeft: Math.max(insets.left + 14, 14),
            paddingRight: Math.max(insets.right + 14, 14),
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Back to home"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <MaterialIcons name="arrow-back" size={24} color={DoggyDexTheme.colors.text} />
          </Pressable>
          <ThemedText style={styles.title}>About</ThemedText>
          <View style={styles.headerSpacer} />
        </View>

        <View style={[styles.card, styles.introCard]}>
          <Image source={DOGGYDEX_LOGO} style={styles.logo} contentFit="contain" />
          <View style={styles.taglineGroup}>
            <ThemedText style={styles.tagline}>Every Dog Has a Story.</ThemedText>
            <ThemedText style={[styles.tagline, styles.taglineAccent]}>Can You Name Them All?</ThemedText>
          </View>
          <ThemedText style={[styles.description, styles.welcome]}>
            Test your breed knowledge, discover unique coats, and rise through the trainer ranks!
          </ThemedText>
          <ThemedText style={styles.description}>
            With hundreds of coats to collect, mystery breeds to uncover, and legendary dogs waiting to be discovered, there&apos;s always a new challenge ahead!
          </ThemedText>
        </View>

        <View style={[styles.card, styles.sectionCard]}>
          <SectionHeading icon="code">Meet the Creator</SectionHeading>
          <View style={styles.personRow}>
            <Image source={CREATOR_PHOTO} accessibilityLabel="Rhys Hall" style={styles.creatorIcon} contentFit="cover" contentPosition="center" />
            <View style={styles.personCopy}>
              <ThemedText style={styles.creatorName}>Rhys Hall</ThemedText>
              <ThemedText style={styles.creatorRole}>Creator, Designer &amp; Developer</ThemedText>
            </View>
          </View>
          <View style={styles.creatorDivider} />
          <View style={styles.detailRow}><MaterialIcons name="location-on" size={18} color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.detailText}>Guelph, Ontario, Canada</ThemedText></View>
          <View style={styles.detailRow}>
            <MaterialIcons name="school" size={18} color={DoggyDexTheme.colors.primary} />
            <View style={styles.educationCopy}>
              <ThemedText style={styles.educationText}>Bachelor of Computing ? University of Guelph</ThemedText>
            </View>
          </View>
          <View style={styles.creatorDivider} />
          <ThemedText style={styles.creatorDescription}>An independently developed passion project combining a love for dogs, learning, and game design.</ThemedText>
        </View>

        <View style={[styles.card, styles.sectionCard]}>
          <SectionHeading icon="star">Special Thanks</SectionHeading>
          <View style={styles.personRow}>
            <View style={styles.contributorIcon}><MaterialIcons name="bug-report" size={21} color={DoggyDexTheme.colors.primary} /></View>
            <View style={styles.personCopy}><ThemedText style={styles.contributorName}>Melanie Hall</ThemedText><ThemedText style={styles.contributorRole}>Software Testing &amp; Quality Assurance</ThemedText></View>
          </View>
          <ThemedText style={styles.contributorBody}>Special thanks for helping test DoggyDex and providing feedback to improve the player experience.</ThemedText>
          <View style={[styles.divider, styles.contributorDivider]} />
          <View style={styles.personRow}>
            <View style={styles.contributorIcon}><MaterialIcons name="photo-camera" size={21} color={DoggyDexTheme.colors.primary} /></View>
            <View style={styles.personCopy}><ThemedText style={styles.contributorName}>Victoria Jordan</ThemedText><ThemedText style={styles.contributorRole}>Photography Contributions</ThemedText></View>
          </View>
          <ThemedText style={styles.contributorBody}>Kennel Assistant at Pinetree Pet Resort in Guelph, Ontario.</ThemedText>
          <ThemedText style={styles.contributorBody}>Special thanks for contributing dog photography to DoggyDex.</ThemedText>
        </View>

        <View style={[styles.card, styles.sectionCard]}>
          <SectionHeading icon="mail-outline">Contact &amp; Support</SectionHeading>
          <ThemedText style={styles.body}>Have a question, found a bug, or want to suggest a new dog breed? We&apos;d love to hear from you!</ThemedText>
          <Pressable accessibilityRole="link" accessibilityLabel={`Email ${SUPPORT_EMAIL}`} accessibilityHint="Opens your email app" onPress={() => emailSupport()} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            <MaterialIcons name="mail-outline" size={21} color={DoggyDexTheme.colors.primary} />
            <ThemedText style={[styles.linkText, styles.email]}>{SUPPORT_EMAIL}</ThemedText>
            <MaterialIcons name="chevron-right" size={22} color={DoggyDexTheme.colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Report a Bug" accessibilityHint="Opens an email with a bug report template" onPress={() => emailSupport(true)} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            <MaterialIcons name="bug-report" size={21} color={DoggyDexTheme.colors.primary} />
            <ThemedText style={styles.linkText}>Report a Bug</ThemedText>
            <MaterialIcons name="chevron-right" size={22} color={DoggyDexTheme.colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="link" accessibilityLabel="Privacy Policy" onPress={() => router.push('/privacy-policy')} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            <MaterialIcons name="shield" size={21} color={DoggyDexTheme.colors.primary} />
            <View style={styles.linkCopy}>
              <ThemedText style={styles.linkText}>Privacy Policy</ThemedText>
            </View>
            <MaterialIcons name="chevron-right" size={22} color={DoggyDexTheme.colors.textMuted} />
          </Pressable>
          {linkError ? <ThemedText selectable accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.body}>{linkError}</ThemedText> : null}
        </View>

        <View style={styles.footer}>
          <ThemedText style={styles.footerText}>Made with ❤️ for dog lovers everywhere.</ThemedText>
          <ThemedText style={styles.footerText}>© 2026 DoggyDex. Created by Rhys Hall.</ThemedText>
          <ThemedText style={[styles.footerText, styles.version]}>Version {version}</ThemedText>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

function SectionHeading({ icon, children }) {
  return <View style={styles.sectionHeading}>
    <MaterialIcons name={icon} size={21} color={DoggyDexTheme.colors.primary} />
    <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{children}</ThemedText>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 14 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,246,232,0.96)',
    ...DoggyDexTheme.shadow,
  },
  title: { flex: 1, color: '#FFFFFF', fontSize: 28, lineHeight: 34, fontWeight: '900', textAlign: 'center' },
  headerSpacer: { width: 44 },
  card: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: 'rgba(255,246,232,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.8)',
    ...DoggyDexTheme.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  introCard: { paddingTop: 6, paddingBottom: 16 },
  logo: { width: '72%', maxWidth: 230, aspectRatio: 1.5 },
  taglineGroup: { width: '100%', maxWidth: 440, gap: 2 },
  taglineAccent: { color: '#B64B00' },
  tagline: { color: DoggyDexTheme.colors.text, fontSize: 18, lineHeight: 25, fontWeight: '800', textAlign: 'center' },
  description: {
    maxWidth: 420,
    marginTop: 6,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    textAlign: 'center',
  },
  welcome: { width: '100%', marginTop: 10, fontSize: 15, lineHeight: 22, fontWeight: '500', color: DoggyDexTheme.colors.text },
  divider: { width: '100%', height: 1, marginVertical: 12, backgroundColor: '#E6D8C8' },
  sectionCard: { marginTop: 12, alignItems: 'stretch' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
  sectionTitle: { flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '800', color: DoggyDexTheme.colors.text },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  personCopy: { flex: 1, minWidth: 0 },
  creatorIcon: { width: 72, height: 72, flexShrink: 0, borderRadius: 18, borderWidth: 2, borderColor: DoggyDexTheme.colors.primary, backgroundColor: '#FFE8CA' },
  contributorIcon: { width: 36, height: 36, flexShrink: 0, borderRadius: 12, backgroundColor: '#FFF0DB', alignItems: 'center', justifyContent: 'center' },
  educationCopy: { flex: 1, minWidth: 0, gap: 2 },
  educationText: { fontSize: 13, lineHeight: 19, color: DoggyDexTheme.colors.textSecondary },
  creatorDivider: { height: 1, backgroundColor: '#ECD8BF', marginVertical: 10 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  detailText: { flex: 1, fontSize: 13, lineHeight: 19, color: DoggyDexTheme.colors.textSecondary },
  creatorDescription: { marginTop: 0, fontSize: 13, lineHeight: 20, color: DoggyDexTheme.colors.textSecondary },
  creatorName: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: DoggyDexTheme.colors.text },
  creatorRole: { fontSize: 14, lineHeight: 20, fontWeight: '600', marginTop: 2, color: DoggyDexTheme.colors.text },
  contributorName: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: DoggyDexTheme.colors.text },
  contributorRole: { fontSize: 13, lineHeight: 19, fontWeight: '600', marginTop: 2, color: '#8C4A1D' },
  contributorBody: { fontSize: 13, lineHeight: 20, marginTop: 6, color: DoggyDexTheme.colors.textSecondary },
  contributorDivider: { marginVertical: 12 },
  body: { fontSize: 14, lineHeight: 21, marginTop: 0, marginBottom: 10, color: DoggyDexTheme.colors.textSecondary },
  linkRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E6D8C8' },
  linkCopy: { flex: 1, minWidth: 0 },
  linkText: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 22, fontWeight: '700', color: DoggyDexTheme.colors.text },
  email: { fontSize: 13, lineHeight: 20 },
  footer: { marginTop: 12, paddingHorizontal: 12, paddingVertical: 10, alignItems: 'center', gap: 2 },
  footerText: { fontSize: 12, lineHeight: 18, textAlign: 'center', color: '#FFFFFF', textShadowColor: 'rgba(35, 28, 22, 0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  version: { fontSize: 11, lineHeight: 16, fontWeight: '400' },
  pressed: { opacity: 0.72 },
});
