import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { MaterialIcons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import appConfig from '../app.json';

const CREATOR_PHOTO = require('../img/me.jpg');
const SUPPORT_EMAIL = 'doggydex.support@gmail.com';
const ABOUT_FEATURES = [
  {
    icon: 'search',
    title: 'Learn to Spot the Difference',
    description: 'Sharpen your eye for the unique characteristics that distinguish every breed.',
  },
  {
    icon: 'collections-bookmark',
    title: 'Build Your DoggyDex',
    description: 'Discover breeds, unlock coat variations, and complete your collection.',
  },
  {
    icon: 'trending-up',
    title: 'Grow as a Trainer',
    description: 'Earn XP, unlock new tiers, and discover legendary dogs.',
  },
  {
    icon: 'emoji-events',
    title: 'Make Every Quiz Count',
    description: 'Build streaks, beat your best scores, and climb the leaderboards.',
  },
];

const PHOTOGRAPHY_CONTRIBUTORS = [
  {
    name: 'Victoria Jordan',
    description: [
      'Kennel Assistant at ',
      { text: 'Pinetree Pet Resort', url: 'https://pinetreepetresort.com/' },
      ', Guelph. Provided several dog photos featured in DoggyDex.',
    ],
  },
];
// Add future Google Play testers only after they agree to be publicly named.
const PUBLIC_PLAYTESTERS = [
  'Melanie Hall',
];
// Photography platforms confirmed as used in DoggyDex.
const PHOTOGRAPHY_SOURCES = [
  { name: 'Unsplash', url: 'https://unsplash.com/' },
  { name: 'Pixabay', url: 'https://pixabay.com/' },
  { name: 'Pexels', url: 'https://www.pexels.com/' },
  { name: 'Wikimedia Commons', url: 'https://commons.wikimedia.org/' },
];
const MUSIC_CREDITS = [
  "Retro BGM — Chan Bad Boy",
  "Wonky — Keyframe Audio",
  "Menu Screen / Lobby Music 7 — cartoon_music"
];
const SOUND_EFFECT_CREDITS = ['Additional sound effects sourced from Pixabay.'];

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
          <View style={styles.taglineGroup}>
            <ThemedText style={styles.tagline}>Every Dog Has a Story.</ThemedText>
            <ThemedText style={[styles.tagline, styles.taglineAccent]}>Can You Name Them All?</ThemedText>
          </View>
          <ThemedText style={styles.description}>
            Think you know your dogs? Discover breeds, uncover hundreds of coat variations, and work your way toward becoming a legendary trainer!
          </ThemedText>
          <View style={styles.featureList}>
            {ABOUT_FEATURES.map((feature, index) => (
              <View key={feature.title} style={[styles.featureRow, index > 0 && styles.featureDivider]}>
                <View style={styles.featureIcon}>
                  <MaterialIcons name={feature.icon} size={20} color={DoggyDexTheme.colors.primary} />
                </View>
                <View style={styles.personCopy}>
                  <ThemedText accessibilityRole="header" style={styles.featureTitle}>{feature.title}</ThemedText>
                  <ThemedText style={styles.featureDescription}>{feature.description}</ThemedText>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={[styles.card, styles.sectionCard]}>
          <SectionHeading icon="mail-outline">Contact &amp; Support</SectionHeading>
          <ThemedText style={styles.body}>Questions, feedback, or found a bug? We&apos;re here to help.</ThemedText>
          <Pressable accessibilityRole="link" accessibilityLabel={`Email Support: ${SUPPORT_EMAIL}`} accessibilityHint="Opens your email app" onPress={() => emailSupport()} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            <MaterialIcons name="mail-outline" size={20} color={DoggyDexTheme.colors.primary} />
            <View style={styles.linkCopy}>
              <ThemedText style={styles.linkText}>Email Support</ThemedText>
              <ThemedText style={styles.email}>{SUPPORT_EMAIL}</ThemedText>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={DoggyDexTheme.colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Report a Bug" accessibilityHint="Opens an email with a bug report template" onPress={() => emailSupport(true)} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            <MaterialIcons name="bug-report" size={20} color={DoggyDexTheme.colors.primary} />
            <View style={styles.linkCopy}>
              <ThemedText style={styles.linkText}>Report a Bug</ThemedText>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={DoggyDexTheme.colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="link" accessibilityLabel="Privacy Policy" onPress={() => router.push('/privacy-policy')} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            <MaterialIcons name="shield" size={20} color={DoggyDexTheme.colors.primary} />
            <View style={styles.linkCopy}>
              <ThemedText style={styles.linkText}>Privacy Policy</ThemedText>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={DoggyDexTheme.colors.textMuted} />
          </Pressable>
          {linkError ? <ThemedText selectable accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.body}>{linkError}</ThemedText> : null}
        </View>

        <AboutAccordion icon="code" title="Meet the Creator">
          <View style={styles.personRow}>
            <Image source={CREATOR_PHOTO} accessibilityLabel="Rhys Hall" style={styles.creatorIcon} contentFit="cover" contentPosition="center" />
            <View style={styles.personCopy}>
              <ThemedText accessibilityRole="header" style={styles.creditSubheading}>Creator, Designer &amp; Developer</ThemedText>
              <ThemedText style={styles.contributorName}>Rhys Hall</ThemedText>
            </View>
          </View>
          <View style={styles.divider} />
          <View style={styles.detailRow}><MaterialIcons name="location-on" size={20} color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.detailText}>Guelph, Ontario, Canada</ThemedText></View>
          <View style={styles.detailRow}>
            <MaterialIcons name="school" size={20} color={DoggyDexTheme.colors.primary} />
            <View style={styles.educationCopy}>
              <ThemedText style={styles.educationText}>Bachelor of Computing · University of Guelph</ThemedText>
            </View>
          </View>
          <ThemedText style={styles.creatorDescription}>
            Dogs have always had a place in my heart growing up. I&apos;ll always remember our family beagle, Kia. She treated every visitor like a long-lost friend, never passed up an opportunity to howl, and always considered unattended food an open invitation!
            {'\n\n'}
            Eventually, I was inspired to create DoggyDex, bringing together my passion for dogs with my interests in learning, programming, and game design.
          </ThemedText>
        </AboutAccordion>

        <AboutAccordion icon="pets" title="A Round of Ap-Paws">
          <ThemedText style={styles.educationText}>A tail-wagging thank you to everyone who helped bring DoggyDex to life!</ThemedText>
          <View style={styles.divider} />
          <ThemedText accessibilityRole="header" style={styles.creditSectionHeading}>Testing &amp; Feedback</ThemedText>
          <View style={styles.creditContributor}>
            <ThemedText accessibilityRole="header" style={styles.creditSubheading}>Playtesters</ThemedText>
            {PUBLIC_PLAYTESTERS.map(name => <ThemedText key={name} style={styles.contributorName}>{name}</ThemedText>)}
            <ThemedText style={[styles.creditDescription, styles.creditParagraph]}>Additional playtesters will be acknowledged after internal testing concludes.</ThemedText>
          </View>
          <View style={styles.divider} />
          <ThemedText accessibilityRole="header" style={styles.creditSectionHeading}>Photography &amp; Images</ThemedText>
          <ThemedText accessibilityRole="header" style={styles.creditSubheading}>Original Photography</ThemedText>
          <CreditContributors contributors={PHOTOGRAPHY_CONTRIBUTORS} openLink={openLink} />
          <View style={styles.creditContributor}>
            <ThemedText accessibilityRole="header" style={styles.creditSubheading}>Additional Photography</ThemedText>
            <ThemedText style={styles.creditDescription}>With thanks to the photographers and creators who share their work through these platforms.</ThemedText>
            {PHOTOGRAPHY_SOURCES.length > 0 && (
              <View style={styles.creditSources}>
                {PHOTOGRAPHY_SOURCES.map((source, index) => (
                  <View key={source.url} style={styles.creditSource}>
                    {index > 0 && <View accessible={false} importantForAccessibility="no" style={styles.creditSourceDot} />}
                    <CreditLink url={source.url} openLink={openLink}>{source.name}</CreditLink>
                  </View>
                ))}
              </View>
            )}
          </View>
          <View style={styles.creditContributor}>
            <ThemedText accessibilityRole="header" style={styles.creditSubheading}>AI-Assisted Imagery</ThemedText>
            <ThemedText style={styles.creditDescription}>Select dog images were created or refined with ChatGPT.</ThemedText>
          </View>
          <View style={styles.divider} />
          <ThemedText accessibilityRole="header" style={styles.creditSectionHeading}>Audio</ThemedText>
          <View>
            <ThemedText accessibilityRole="header" style={styles.creditSubheading}>Music</ThemedText>
            {MUSIC_CREDITS.map(track => <ThemedText key={track} style={styles.contributorName}>{track}</ThemedText>)}
          </View>
          <View style={styles.creditContributor}>
            <ThemedText accessibilityRole="header" style={styles.creditSubheading}>Sound Effects</ThemedText>
            {SOUND_EFFECT_CREDITS.map(credit => <ThemedText key={credit} style={styles.creditDescription}>{credit}</ThemedText>)}
          </View>
          <ThemedText style={[styles.educationText, styles.creditParagraph]}>
            Audio sourced from{' '}
            <CreditLink url="https://pixabay.com/" openLink={openLink}>Pixabay</CreditLink>
            {' '}under the{' '}
            <CreditLink url="https://pixabay.com/service/license-summary/" openLink={openLink}>Pixabay Content License</CreditLink>.
          </ThemedText>
        </AboutAccordion>

        <View style={styles.footer}>
          <ThemedText style={styles.footerText}>Made with ❤️ for dog lovers everywhere</ThemedText>
          <ThemedText style={[styles.footerText, styles.version]}>© 2026 DoggyDex · Version {version}</ThemedText>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

function CreditContributors({ contributors, openLink }) {
  return contributors.map((contributor, index) => (
    <View key={contributor.name} style={[styles.contributorRow, index > 0 && styles.creditContributor]}>
      <View style={styles.personCopy}>
        <ThemedText style={styles.contributorName}>{contributor.name}</ThemedText>
        <ThemedText style={styles.contributorBody}>
          {Array.isArray(contributor.description)
            ? contributor.description.map((part, index) => typeof part === 'string'
              ? part
              : <CreditLink key={index} url={part.url} openLink={openLink}>{part.text}</CreditLink>)
            : contributor.description}
        </ThemedText>
      </View>
    </View>
  ));
}

function CreditLink({ url, openLink, children }) {
  return <ThemedText accessibilityRole="link" accessibilityHint="Opens an external website"
    onPress={() => void openLink(url, `Couldn't open this link. Please visit ${url}.`)}
    style={[styles.educationText, styles.audioCreditLink]}>{children}</ThemedText>;
}

function AboutAccordion({ icon, title, children }) {
  const [expanded, setExpanded] = useState(false);
  const [contentHeight, setContentHeight] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: reduceMotion ? 0 : 220,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [expanded, progress, reduceMotion]);

  return <View style={[styles.card, styles.sectionCard, styles.accordionCard]}>
    <Pressable accessibilityRole="button" accessibilityLabel={title}
      accessibilityState={{ expanded }}
      accessibilityHint={expanded ? 'Collapse section' : 'Expand section'}
      onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.accordionHeader, pressed && styles.pressed]}>
      <MaterialIcons name={icon} size={20} color={DoggyDexTheme.colors.primary} />
      <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{title}</ThemedText>
      <Animated.View style={{ transform: [{ rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
        <MaterialIcons name="keyboard-arrow-down" size={24} color={DoggyDexTheme.colors.primary} />
      </Animated.View>
    </Pressable>
    <Animated.View pointerEvents={expanded ? 'auto' : 'none'}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!expanded}
      style={{ overflow: 'hidden', height: progress.interpolate({ inputRange: [0, 1], outputRange: [0, contentHeight] }), opacity: progress }}>
      <View style={styles.accordionBody} onLayout={event => setContentHeight(event.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  </View>;
}

function SectionHeading({ icon, children }) {
  return <View style={styles.sectionHeading}>
    <MaterialIcons name={icon} size={20} color={DoggyDexTheme.colors.primary} />
    <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{children}</ThemedText>
  </View>;
}

// Shared hierarchy: card heading, content heading, body, supporting description.
// People's names always use body typography, including the creator.
const ABOUT_TYPE = {
  cardHeading: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: DoggyDexTheme.colors.text },
  contentHeading: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: DoggyDexTheme.colors.text },
  body: { fontSize: 13, lineHeight: 19, fontWeight: '400', color: DoggyDexTheme.colors.text },
  description: { fontSize: 12, lineHeight: 18, fontWeight: '400', color: '#604D3E' },
  introBody: { fontSize: 15, lineHeight: 22, fontWeight: '400', color: '#604D3E' },
};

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
    paddingVertical: 12,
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
  introCard: { paddingTop: 16, paddingBottom: 7 },
  featureList: { width: '100%', marginTop: 8 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
  featureDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E6D8C8' },
  featureIcon: { width: 36, height: 36, flexShrink: 0, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0DB' },
  featureTitle: { ...ABOUT_TYPE.contentHeading, fontSize: 15, lineHeight: 22 },
  featureDescription: { ...ABOUT_TYPE.introBody, marginTop: 3 },
  taglineGroup: { width: '100%', maxWidth: 440, gap: 2 },
  taglineAccent: { color: '#B64B00' },
  tagline: { color: DoggyDexTheme.colors.text, fontSize: 18, lineHeight: 25, fontWeight: '800', textAlign: 'center' },
  description: {
    maxWidth: 420,
    marginTop: 12,
    ...ABOUT_TYPE.introBody,
    textAlign: 'center',
  },
  divider: { width: '100%', height: StyleSheet.hairlineWidth, marginVertical: 8, backgroundColor: '#E6D8C8' },
  sectionCard: { marginTop: 10, alignItems: 'stretch' },
  accordionCard: { paddingHorizontal: 0, paddingVertical: 0, shadowOpacity: 0.04, shadowRadius: 3, elevation: 1, borderColor: '#E6D8C8' },
  accordionHeader: { minHeight: 52, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  accordionBody: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
  sectionTitle: { ...ABOUT_TYPE.cardHeading, flex: 1 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  contributorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  personCopy: { flex: 1, minWidth: 0 },
  creatorIcon: { width: 72, height: 72, flexShrink: 0, borderRadius: 18, borderWidth: 2, borderColor: DoggyDexTheme.colors.primary, backgroundColor: '#FFE8CA' },
  educationCopy: { flex: 1, minWidth: 0, gap: 2 },
  educationText: { ...ABOUT_TYPE.description },
  creditContributor: { marginTop: 8 },
  creditParagraph: { marginTop: 4 },
  creditDescription: { ...ABOUT_TYPE.description },
  creditSources: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7, rowGap: 3, marginTop: 3 },
  creditSource: { flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '100%', flexShrink: 1 },
  creditSourceDot: { width: 3, height: 3, borderRadius: 2, flexShrink: 0, backgroundColor: DoggyDexTheme.colors.textMuted, opacity: 0.6 },
  creditSectionHeading: { ...ABOUT_TYPE.contentHeading, fontWeight: '700', marginBottom: 6 },
  creditSubheading: { ...ABOUT_TYPE.contentHeading, marginBottom: 3, color: '#8C4A1D' },
  audioCreditLink: { textDecorationLine: 'underline', color: DoggyDexTheme.colors.primary },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 2 },
  detailText: { ...ABOUT_TYPE.description, flex: 1 },
  creatorDescription: { ...ABOUT_TYPE.description, marginTop: 3 },
  contributorName: { ...ABOUT_TYPE.body },
  contributorBody: { ...ABOUT_TYPE.description, marginTop: 3 },
  body: { ...ABOUT_TYPE.description, marginBottom: 8 },
  linkRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E6D8C8' },
  linkCopy: { flex: 1, minWidth: 0 },
  linkText: { ...ABOUT_TYPE.contentHeading, flexShrink: 1, minWidth: 0 },
  email: { ...ABOUT_TYPE.description, marginTop: 3 },
  footer: { marginTop: 12, paddingHorizontal: 12, paddingVertical: 10, alignItems: 'center', gap: 2 },
  footerText: { fontSize: 12, lineHeight: 18, textAlign: 'center', color: '#FFFFFF', textShadowColor: 'rgba(35, 28, 22, 0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  version: { fontSize: 11, lineHeight: 16, fontWeight: '400' },
  pressed: { opacity: 0.72 },
});
