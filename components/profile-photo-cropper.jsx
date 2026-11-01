import { DoggyDexTheme } from '@/constants/theme';
import { clampAvatarFrame, getAvatarCrop } from '@/lib/avatar-crop';
import { MaterialIcons } from '@expo/vector-icons';
import { useId, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, Line, Mask, Rect } from 'react-native-svg';

const CENTER = { zoom: 1, x: 0, y: 0 };

function touchPosition(touches) {
  const a = touches[0];
  const b = touches[1] || a;
  return {
    count: touches.length,
    x: (a.pageX + b.pageX) / 2,
    y: (a.pageY + b.pageY) / 2,
    distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
  };
}

export function ProfilePhotoCropper({ asset, manipulator, onCancel, onSave }) {
  const insets = useSafeAreaInsets();
  const guideId = useId().replace(/:/g, '');
  const maskId = `avatarMask${guideId}`;
  const clipId = `avatarCircle${guideId}`;
  const [image, setImage] = useState(asset);
  const [frame, setFrame] = useState(CENTER);
  const [size, setSize] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const rotation = useRef(0);
  const working = useRef(false);
  const gesture = useRef(null);
  const previewFrame = clampAvatarFrame(image, size, frame);
  const latest = useRef({ image, frame: previewFrame, size });
  latest.current = { image, frame: previewFrame, size };

  function updateFrame(next) {
    const current = latest.current;
    const safe = clampAvatarFrame(current.image, current.size, next);
    latest.current.frame = safe;
    setFrame(safe);
  }

  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !working.current && latest.current.size > 0,
    onMoveShouldSetPanResponder: () => !working.current,
    onPanResponderGrant: event => {
      gesture.current = { touch: touchPosition(event.nativeEvent.touches), frame: latest.current.frame };
      setDragging(true);
    },
    onPanResponderMove: event => {
      if (!event.nativeEvent.touches.length || working.current) return;
      const touch = touchPosition(event.nativeEvent.touches);
      const start = gesture.current;
      if (!start || touch.count !== start.touch.count) {
        gesture.current = { touch, frame: latest.current.frame };
        return;
      }
      const ratio = start.touch.distance > 0 ? touch.distance / start.touch.distance : 1;
      updateFrame({
        zoom: start.frame.zoom * ratio,
        x: start.frame.x + touch.x - start.touch.x,
        y: start.frame.y + touch.y - start.touch.y,
      });
    },
    onPanResponderRelease: () => { gesture.current = null; setDragging(false); },
    onPanResponderTerminate: () => { gesture.current = null; setDragging(false); },
  })).current;

  async function rotate() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    let context, rendered;
    try {
      const degrees = (rotation.current + 90) % 360;
      context = manipulator.ImageManipulator.manipulate(asset.uri);
      if (degrees) context.rotate(degrees);
      rendered = await context.renderAsync();
      const result = await rendered.saveAsync({ format: manipulator.SaveFormat.PNG });
      rotation.current = degrees;
      setLoaded(false);
      setImage(result);
      setFrame(CENTER);
    } catch {
      setError('Couldn’t rotate this photo. Please try again.');
    } finally {
      rendered?.release();
      context?.release();
      working.current = false;
      setBusy(false);
    }
  }

  async function usePhoto() {
    if (working.current || !loaded || !size) return;
    working.current = true;
    setBusy(true);
    setError(null);
    let context, rendered;
    try {
      context = manipulator.ImageManipulator.manipulate(image.uri);
      context.crop(getAvatarCrop(image, size, latest.current.frame));
      context.resize({ width: 512, height: 512 });
      rendered = await context.renderAsync();
      const result = await rendered.saveAsync({ format: manipulator.SaveFormat.JPEG, compress: 0.85, base64: true });
      if (!await onSave({ ...result, mimeType: 'image/jpeg' })) {
        setError('Couldn’t save your photo. Please try again.');
      }
    } catch {
      setError('Couldn’t prepare your photo. Please try again.');
    } finally {
      rendered?.release();
      context?.release();
      working.current = false;
      setBusy(false);
    }
  }

  const scale = size / Math.min(image.width, image.height) * previewFrame.zoom;
  const iconButton = (name, label, onPress, disabled = busy) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed, disabled && styles.disabled]}>
      <MaterialIcons name={name} size={25} color="#FFFFFF" />
    </Pressable>
  );

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={() => { if (!working.current) onCancel(); }}>
      <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12), paddingLeft: Math.max(insets.left, 12), paddingRight: Math.max(insets.right, 12) }]}>
        <StatusBar barStyle="light-content" backgroundColor="#171410" />
        <View style={styles.toolbar}>
          {iconButton('arrow-back', 'Cancel photo editing', onCancel)}
          {iconButton('rotate-right', 'Rotate photo clockwise', rotate, busy || !loaded)}
          {iconButton('crop-free', 'Reset crop framing', () => updateFrame(CENTER))}
          <View style={styles.spacer} />
          <Pressable accessibilityRole="button" accessibilityLabel="Use Photo" accessibilityState={{ disabled: busy || !loaded, busy }} disabled={busy || !loaded} onPress={usePhoto} style={({ pressed }) => [styles.usePhoto, pressed && styles.pressed, (busy || !loaded) && styles.disabled]}>
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text maxFontSizeMultiplier={1.3} style={styles.usePhotoText}>Use Photo</Text>}
          </Pressable>
        </View>
        <Text style={styles.title}>Your profile photo</Text>
        <View style={styles.stage} onLayout={event => {
          const { width, height } = event.nativeEvent.layout;
          setSize(Math.max(1, Math.min(width - 16, height - 16, 480)));
        }}>
          {size > 0 ? <View style={{ width: size, height: size, overflow: 'hidden' }} {...responder.panHandlers}>
            <Image source={{ uri: image.uri }} resizeMode="stretch" onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setError('Couldn’t open this photo. Go back and choose another.'); }} style={{ position: 'absolute', width: image.width * scale, height: image.height * scale, left: (size - image.width * scale) / 2 + previewFrame.x, top: (size - image.height * scale) / 2 + previewFrame.y }} />
            <Svg pointerEvents="none" width={size} height={size} style={StyleSheet.absoluteFill}>
              <Defs>
                <Mask id={maskId}><Rect width={size} height={size} fill="white" /><Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill="black" /></Mask>
                <ClipPath id={clipId}><Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} /></ClipPath>
              </Defs>
              <Rect width={size} height={size} fill="#171410" opacity={0.82} mask={`url(#${maskId})`} />
              <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth={1.5} />
              {dragging ? [1, 2].flatMap(n => [
                <Line key={`v${n}`} x1={size * n / 3} x2={size * n / 3} y1={0} y2={size} stroke="rgba(255,255,255,0.22)" clipPath={`url(#${clipId})`} />,
                <Line key={`h${n}`} x1={0} x2={size} y1={size * n / 3} y2={size * n / 3} stroke="rgba(255,255,255,0.22)" clipPath={`url(#${clipId})`} />,
              ]) : null}
            </Svg>
          </View> : null}
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Text style={styles.hint}>Drag to position · Pinch to zoom</Text>
        <View style={styles.zoomControls}>
          {iconButton('remove', 'Zoom out', () => updateFrame({ ...frame, zoom: frame.zoom - 0.25 }), busy || frame.zoom <= 1)}
          <Text style={styles.zoomLabel}>{Math.round(frame.zoom * 100)}%</Text>
          {iconButton('add', 'Zoom in', () => updateFrame({ ...frame, zoom: frame.zoom + 0.25 }), busy || frame.zoom >= 4)}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#171410' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48 },
  spacer: { flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  usePhoto: { minWidth: 110, minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', backgroundColor: DoggyDexTheme.colors.primary, borderRadius: DoggyDexTheme.radii.small, borderWidth: 1, borderColor: DoggyDexTheme.colors.gold },
  usePhotoText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  title: { color: DoggyDexTheme.colors.card, textAlign: 'center', fontSize: 18, fontWeight: '700', marginTop: 20, marginBottom: 8 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 1 },
  hint: { color: '#D7CDC1', textAlign: 'center', fontSize: 13, marginTop: 12 },
  zoomControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 8, gap: 12 },
  zoomLabel: { color: '#FFFFFF', fontSize: 13, minWidth: 44, textAlign: 'center', fontVariant: ['tabular-nums'] },
  error: { color: DoggyDexTheme.colors.gold, textAlign: 'center', fontSize: 14, paddingHorizontal: 16, marginTop: 8 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
});
