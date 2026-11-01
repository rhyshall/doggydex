import { useEffect, useState } from 'react';

// Keep the first example readable, then remove waiting as the player learns.
// The same flip duration drives both the cards and the reward handoff.
export function getDiscoveryPacing(round = 0, reduced = false) {
  if (reduced) return { revealDelay: 0, flipDuration: 0, rewardDelay: 0 };
  const flipDuration = round === 0 ? 440 : round === 1 ? 280 : round < 6 ? 220 : 160;
  // Finish the chosen flip, then reveal both other cards together after a beat.
  const revealDelay = flipDuration + (round === 0 ? 60 : round === 1 ? 35 : 20);
  return { revealDelay, flipDuration, rewardDelay: revealDelay + flipDuration };
}

export function useWildDiscoveryReveal(revealKey, pacing = getDiscoveryPacing()) {
  const { revealDelay, rewardDelay } = pacing;
  const [phase, setPhase] = useState(null);
  useEffect(() => {
    setPhase(null);
    if (revealKey === null || rewardDelay === 0) return undefined;
    const reveal = setTimeout(() => setPhase({ key: revealKey, all: true, reward: false }), revealDelay);
    const reward = setTimeout(() => setPhase({ key: revealKey, all: true, reward: true }), rewardDelay);
    return () => { clearTimeout(reveal); clearTimeout(reward); };
  }, [revealKey, revealDelay, rewardDelay]);
  return {
    revealAll: revealKey !== null && (rewardDelay === 0 || (phase?.key === revealKey && phase.all)),
    showReward: revealKey === null || rewardDelay === 0 || (phase?.key === revealKey && phase.reward),
  };
}
