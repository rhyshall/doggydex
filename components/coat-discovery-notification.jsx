import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { coatNotificationPosition } from '@/lib/coat-notification-position';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from './themed-text';
import { playSoundEffect, SFX } from '@/lib/audio-manager';

// The parent owns the durable receipt. Only acknowledge after every coat in
// this receipt has been shown; question changes never reset this sequence.
export function CoatDiscoveryNotification({ reward, active, reduceMotion, onFinished, style, question, obstacles = [], mascotRef }) {
  const host = useRef(null);
  const obstacleRefs = useRef(obstacles);
  obstacleRefs.current = obstacles;
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [placement, setPlacement] = useState(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [index, setIndex] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const sparkle = useRef(new Animated.Value(0)).current;
  const coat = reward.coats[index];
  const starterBonus = reward.kind === 'starter';
  const floatDistance = starterBonus ? 8 : 28;
  const displayDuration = starterBonus ? 1800 : 2800;
  const soundedCoats = useRef(new Set());
  useEffect(() => {
    if (!active || !coat || (mascotRef && !placement)) return;
    const key = `${reward.id}:${index}`;
    if (soundedCoats.current.has(key)) return;
    soundedCoats.current.add(key);
    void playSoundEffect(starterBonus ? SFX.STARTER_BONUS : SFX.COAT_UNLOCK);
  }, [active, coat, starterBonus, mascotRef, placement, reward.id, index]);
  useEffect(() => {
    let cancelled = false;
    if (!mascotRef) setPlacement(null);
    const target = reward.answerAnchor;
    if (!active || (!mascotRef && (!target || target.question !== question)) || !size.width || !size.height) return;
    const measure = node => new Promise(resolve => {
      if (!node?.measureInWindow) return resolve(null);
      node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
    });
    void Promise.all([measure(host.current), measure(mascotRef?.current || target?.card), measure(starterBonus && target?.question === question ? target.card : null), ...(mascotRef ? [] : obstacleRefs.current.map(ref => measure(ref.current)))]).then(([origin, anchor, answer, ...rects]) => {
      if (cancelled || !origin || !anchor) return;
      let position;
      if (starterBonus && answer) {
        position = coatNotificationPosition({ anchor: answer, obstacles: [anchor], ...size, viewport: { width: viewportWidth, height: viewportHeight }, insets, floatDistance });
        if (position) { setPlacement({ left: position.left - origin.x, top: position.top - origin.y, width: size.width }); return; }
      }
      if (mascotRef) {
        const top = anchor.y - size.height - 12;
        if (top - floatDistance >= insets.top + 8) {
          position = { left: Math.max(insets.left + 12, Math.min(anchor.x + anchor.width / 2 - size.width / 2, viewportWidth - insets.right - size.width - 12)), top };
        } else {
          // Narrow screens use the clear space to the mascot's right. This also
          // avoids the back button on the left, without shifting the quiz card.
          const left = anchor.x + anchor.width + 12;
          const availableWidth = viewportWidth - insets.right - 12 - left;
          setPlacement({ left: left - origin.x, top: Math.max(insets.top + floatDistance + 8, anchor.y + anchor.height - size.height) - origin.y, width: Math.min(260, availableWidth) });
          return;
        }
      } else position = coatNotificationPosition({ anchor, obstacles: rects.filter(Boolean), ...size, viewport: { width: viewportWidth, height: viewportHeight }, insets, floatDistance });
      if (position) setPlacement({ left: position.left - origin.x, top: position.top - origin.y, width: size.width });
    });
    return () => { cancelled = true; };
  }, [reward, question, active, size, viewportWidth, viewportHeight, insets, mascotRef, starterBonus, floatDistance]);
  useEffect(() => {
    if (!active || !coat) return undefined;
    progress.setValue(0);
    sparkle.setValue(0);
    float.setValue(0);
    const rise = Animated.timing(float, { toValue: reduceMotion ? 0 : -floatDistance, duration: displayDuration, useNativeDriver: true });
    const entrance = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : 320, easing: Easing.out(Easing.back(1.15)), useNativeDriver: true }),
      Animated.delay(displayDuration - 540),
      Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 0 : 220, useNativeDriver: true }),
    ]);
    const glint = Animated.sequence([
      Animated.delay(320),
      Animated.timing(sparkle, { toValue: 1, duration: reduceMotion ? 0 : 180, useNativeDriver: true }),
      Animated.timing(sparkle, { toValue: 0, duration: reduceMotion ? 0 : 400, useNativeDriver: true }),
    ]);
    entrance.start();
    rise.start();
    if (!reduceMotion) glint.start();
    // Never depend on a native animation completion callback to drain rewards.
    const timer = setTimeout(() => {
      if (index + 1 < reward.coats.length) setIndex(index + 1);
      else onFinished(reward);
    }, displayDuration);
    return () => { clearTimeout(timer); entrance.stop(); glint.stop(); rise.stop(); };
  }, [active, coat, index, onFinished, progress, reduceMotion, reward, sparkle, float, floatDistance, displayDuration]);
  if (!active || !coat) return null;
  return <View ref={host} collapsable={false} pointerEvents="none" style={[styles.position, style]}>
    <Animated.View onLayout={event => { const { width, height } = event.nativeEvent.layout; setSize(current => current.width === width && current.height === height ? current : { width, height }); }} accessibilityLiveRegion="polite" style={[styles.card, starterBonus && styles.starterCard, placement && { position: 'absolute', ...placement }, {
      opacity: mascotRef && !placement ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [{ translateY: float }, { scale: starterBonus && !reduceMotion ? progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) : 1 }],
    }]}>
      {starterBonus ? <View style={styles.starterIcon}><MaterialIcons name="pets" size={25} color="#BF871D" /><Animated.View style={[styles.sparkle, { opacity: sparkle }]}><MaterialIcons name="auto-awesome" size={18} color="#E5B044" /></Animated.View></View> : <View style={styles.photoWrap}>
        <Image source={coat.imageSource} accessibilityLabel={coat.name} contentFit="cover" style={styles.photo} />
        <Animated.View style={[styles.sparkle, { opacity: sparkle, transform: [{ scale: sparkle.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.15] }) }] }]}>
          <MaterialIcons name="auto-awesome" size={20} color="#C99B3D" />
        </Animated.View>
      </View>}
      <View style={styles.copy}>
        {starterBonus ? <><ThemedText style={styles.starterHeading}>STARTER BONUS!</ThemedText><ThemedText style={styles.starterAmount}>+{reward.bonusXP} XP</ThemedText></> : <>
          <View style={styles.headingRow}><MaterialIcons name="pets" size={12} color="#A77B2B" /><ThemedText style={styles.heading}>{reward.kind === 'breed' ? 'New Breed!' : 'New Coat!'}</ThemedText></View>
          <ThemedText style={styles.name}>{coat.name}</ThemedText>
          {reward.kind !== 'breed' ? <ThemedText style={styles.breed}>{reward.breedName}</ThemedText> : null}
        </>}
      </View>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  position: { position: 'absolute', top: 18, left: 12, right: 12, height: 65, alignItems: 'center', justifyContent: 'flex-end', zIndex: 30, elevation: 20 },
  card: { width: '100%', maxWidth: 260, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 7, borderRadius: 16, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: '#E7B966', shadowColor: '#DCA13D', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.22, shadowRadius: 8, elevation: 4 },
  starterCard: { maxWidth: 200, borderWidth: 2, borderColor: '#D9AA3F', backgroundColor: '#FFF6E8', shadowOpacity: 0.26 },
  starterHeading: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#563C27' },
  starterAmount: { fontSize: 23, lineHeight: 28, fontWeight: '800', color: '#8A5709' },
  photoWrap: { width: 44, height: 44 },
  starterIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0C2' },
  photo: { width: 44, height: 44, borderRadius: 10 },
  sparkle: { position: 'absolute', top: -5, right: -5 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  heading: { flexShrink: 1, fontSize: 10, lineHeight: 13, fontWeight: '800', color: '#8D6829' },
  name: { fontSize: 15, lineHeight: 19, fontWeight: '800', color: '#5C432D' },
  breed: { fontSize: 12, lineHeight: 16, color: '#795639' },
});
