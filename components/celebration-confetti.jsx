import { useEffect, useRef } from 'react';
import { Animated as RNAnimated, Easing as RNEasing, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { quizStyles } from '@/styles/quizStyles';

const RANK_CONFETTI = Array.from({ length: 28 }, (_, index) => {
  const angle = (index / 28) * Math.PI * 2;
  const distance = 125 + (index % 5) * 18;
  return {
    color: ['#F4D35E', '#FF9F1C', '#5FA777', '#FFFFFF', '#C887E8'][index % 5],
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance + 65,
    rotation: 180 + (index % 4) * 105,
    delay: (index % 7) * 28,
    isRound: index % 3 === 0,
  };
});

export function CelebrationConfetti({ colors, paws = false, reduceMotion = false }) {
  const particleAnimations = useRef(RANK_CONFETTI.map(() => new RNAnimated.Value(0))).current;

  useEffect(() => {
    if (reduceMotion) return undefined;
    const animation = RNAnimated.parallel(
      particleAnimations.map((value, index) => RNAnimated.sequence([
        RNAnimated.delay(RANK_CONFETTI[index].delay),
        RNAnimated.timing(value, {
          toValue: 1,
          duration: 1050,
          easing: RNEasing.out(RNEasing.cubic),
          useNativeDriver: true,
        }),
      ]))
    );
    animation.start();
    return () => animation.stop();
  }, [particleAnimations, reduceMotion]);

  if (reduceMotion) return null;
  return (
    <View pointerEvents="none" style={quizStyles.rankConfettiLayer}>
      {RANK_CONFETTI.map((particle, index) => {
        const progress = particleAnimations[index];
        return (
          <RNAnimated.View
            key={`rank-confetti-${index}`}
            style={[
              quizStyles.rankConfettiParticle,
              particle.isRound && quizStyles.rankConfettiParticleRound,
              {
                backgroundColor: paws && index % 4 === 0 ? 'transparent' : colors?.[index % colors.length] || particle.color,
                opacity: progress.interpolate({
                  inputRange: [0, 0.12, 0.72, 1],
                  outputRange: [0, 1, 1, 0],
                }),
                transform: [
                  { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, particle.x] }) },
                  { translateY: progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, particle.y - 55, particle.y] }) },
                  { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${particle.rotation}deg`] }) },
                  { scale: progress.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.3, 1, 0.75] }) },
                ],
              },
            ]}
          >
            {paws && index % 4 === 0 ? <MaterialIcons name="pets" size={15} color={colors?.[index % colors.length] || particle.color} /> : null}
          </RNAnimated.View>
        );
      })}
    </View>
  );
}

