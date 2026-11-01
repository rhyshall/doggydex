import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { canShowTutorial } from '@/lib/onboarding-rules';
import { claimUserTutorial } from '@/lib/user-store';

export function useQuizTutorial({ uid, onboarding, blocked, ended }) {
  const [queue, setQueue] = useState([]);
  const [queueUid, setQueueUid] = useState(uid);
  const [active, setActive] = useState(null);
  const [screenReader, setScreenReader] = useState(false);
  const latest = useRef({});
  latest.current = { uid, onboarding, blocked, ended };
  const requested = useRef(new Set());
  const generation = useRef(0);
  const timers = useRef(new Set());
  const claiming = useRef(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => { if (mounted) setScreenReader(enabled); });
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => { mounted = false; listener.remove(); };
  }, []);

  useEffect(() => {
    const pendingTimers = timers.current;
    generation.current += 1;
    requested.current.clear();
    setQueue([]);
    setQueueUid(uid);
    setActive(null);
    claiming.current = false;
    return () => {
      generation.current += 1;
      pendingTimers.forEach(clearTimeout);
      pendingTimers.clear();
    };
  }, [uid]);

  const request = useCallback((flag, delay = 0) => {
    if (!latest.current.uid || !canShowTutorial(latest.current.onboarding, flag) || requested.current.has(flag)) return;
    requested.current.add(flag);
    const timeout = setTimeout(() => {
      timers.current.delete(timeout);
      setQueue((previous) => [...previous, flag]);
    }, delay);
    timers.current.add(timeout);
  }, []);

  useEffect(() => {
    if (queueUid !== uid || blocked || active || claiming.current || !queue.length) return;
    const flag = queue[0];
    if ((ended && flag !== 'hasSeenRankTutorial') || !canShowTutorial(onboarding, flag)) {
      setQueue((previous) => previous.slice(1));
      return;
    }
    const currentGeneration = generation.current;
    claiming.current = true;
    claimUserTutorial(uid, flag).then((claimed) => {
      if (generation.current !== currentGeneration) return;
      if (claimed && (!latest.current.ended || flag === 'hasSeenRankTutorial')) setActive(flag);
    }).catch((error) => {
      // No tutorial was shown. Let a later occurrence retry this flag.
      if (generation.current === currentGeneration) requested.current.delete(flag);
      console.warn('Could not save quiz tutorial', error);
    }).finally(() => {
      if (generation.current !== currentGeneration) return;
      claiming.current = false;
      setQueue((previous) => previous.filter((item) => item !== flag));
    });
  }, [active, blocked, ended, onboarding, queue, queueUid, uid]);

  const dismiss = useCallback(() => setActive(null), []);
  const visible = queueUid === uid && !blocked && (!ended || active === 'hasSeenRankTutorial') ? active : null;
  // Pause the hint's reading time while an existing reward/exit overlay is up.
  useEffect(() => {
    if (!visible || screenReader || visible === 'hasSeenLivesTutorial') return undefined;
    const timeout = setTimeout(dismiss, visible === 'hasSeenDiscoveryTutorial' ? 5500 : 4200);
    return () => clearTimeout(timeout);
  }, [dismiss, screenReader, visible]);

  useEffect(() => {
    if (ended) setActive((flag) => flag === 'hasSeenRankTutorial' ? flag : null);
  }, [ended]);
  return { active: visible, request, dismiss };
}
