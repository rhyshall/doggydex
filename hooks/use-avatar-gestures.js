import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { clampAvatarFrame, pinchAvatarFrame } from '@/lib/avatar-crop';

export function useAvatarGestures(image, size, enabled, onActiveChange) {
  const frame = useSharedValue({ zoom: 1, x: 0, y: 0 });
  const geometry = useSharedValue({ width: image.width, height: image.height, size, uri: image.uri });
  const panPrevious = useSharedValue(null);
  const pinchPrevious = useSharedValue(null);
  const panning = useSharedValue(false);
  const pinching = useSharedValue(false);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const previous = geometry.value;
    const next = { width: image.width, height: image.height, size, uri: image.uri };
    const ratio = previous.size > 0 ? size / previous.size : 1;
    geometry.value = next;
    frame.value = clampAvatarFrame(next, size, previous.uri !== image.uri
      ? { zoom: 1, x: 0, y: 0 }
      : { ...frame.value, x: frame.value.x * ratio, y: frame.value.y * ratio });
    panPrevious.value = null;
    pinchPrevious.value = null;
  }, [image.width, image.height, image.uri, size, frame, geometry, panPrevious, pinchPrevious]);

  // Only the percentage/buttons cross to JS. Image motion stays on the UI thread.
  useAnimatedReaction(() => Math.round(frame.value.zoom * 100), (percent, previous) => {
    if (percent !== previous) runOnJS(setZoom)(percent / 100);
  });
  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value.x }, { translateY: frame.value.y }, { scale: frame.value.zoom }],
  }));

  const updateFrame = useCallback(next => {
    const dimensions = geometry.value;
    frame.value = clampAvatarFrame(dimensions, dimensions.size, next);
    panPrevious.value = null;
    pinchPrevious.value = null;
  }, [frame, geometry, panPrevious, pinchPrevious]);
  const changeZoom = useCallback(delta => {
    updateFrame({ ...frame.value, zoom: frame.value.zoom + delta });
  }, [frame, updateFrame]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan().enabled(enabled).minDistance(0).averageTouches(true)
      .onStart(event => {
        panning.value = true;
        panPrevious.value = { x: event.translationX, y: event.translationY, count: event.numberOfPointers };
        runOnJS(onActiveChange)(true);
      })
      .onUpdate(event => {
        const previous = panPrevious.value;
        panPrevious.value = { x: event.translationX, y: event.translationY, count: event.numberOfPointers };
        // Pinch owns two-finger translation. Rebase when a finger enters/leaves
        // so Android's pointer changes cannot jump or double-apply movement.
        if (pinching.value || event.numberOfPointers !== 1 || !previous || previous.count !== 1) return;
        const dimensions = geometry.value;
        frame.value = clampAvatarFrame(dimensions, dimensions.size, {
          ...frame.value,
          x: frame.value.x + event.translationX - previous.x,
          y: frame.value.y + event.translationY - previous.y,
        });
      })
      .onFinalize(() => {
        panning.value = false;
        panPrevious.value = null;
        if (!pinching.value) runOnJS(onActiveChange)(false);
      });
    const pinch = Gesture.Pinch().enabled(enabled)
      .onStart(event => {
        pinching.value = true;
        pinchPrevious.value = { x: event.focalX, y: event.focalY, scale: event.scale, count: event.numberOfPointers };
        runOnJS(onActiveChange)(true);
      })
      .onUpdate(event => {
        const previous = pinchPrevious.value;
        const focal = { x: event.focalX, y: event.focalY, scale: event.scale, count: event.numberOfPointers };
        pinchPrevious.value = focal;
        if (!previous || previous.scale <= 0 || event.scale <= 0 || previous.count !== focal.count) return;
        const dimensions = geometry.value;
        frame.value = pinchAvatarFrame(dimensions, dimensions.size, frame.value, event.scale / previous.scale, previous, focal);
      })
      .onFinalize(() => {
        pinching.value = false;
        pinchPrevious.value = null;
        panPrevious.value = null;
        if (!panning.value) runOnJS(onActiveChange)(false);
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [enabled, frame, geometry, onActiveChange, panPrevious, pinchPrevious, panning, pinching]);
  return { frame, zoom, imageStyle, gesture, updateFrame, changeZoom };
}
