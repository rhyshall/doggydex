import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

// Measure content independently so changes can expand/shrink its parent
// gradually, including while that parent is inside a bounded ScrollView.
export function SmoothHeight({ children, reduceMotion = false }) {
  const [contentHeight, setContentHeight] = useState(0);
  const height = useRef(new Animated.Value(0)).current;
  useLayoutEffect(() => {
    if (reduceMotion) {
      height.setValue(contentHeight);
      return;
    }
    const animation = Animated.timing(height, {
      toValue: contentHeight,
      duration: 320,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [contentHeight, height, reduceMotion]);
  return <Animated.View style={{ width: '100%', height, overflow: 'hidden' }}>
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}
      onLayout={event => setContentHeight(Math.ceil(event.nativeEvent.layout.height))}>
      {children}
    </View>
  </Animated.View>;
}
