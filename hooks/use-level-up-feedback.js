import { useCallback, useEffect, useRef, useState } from 'react';
import { getLevelUpFeedbackLevels } from '@/lib/level-up-feedback';

export function useLevelUpFeedback(active, blocked, uid) {
  const [levels, setLevels] = useState([]);
  const enabled = useRef(active);
  const seen = useRef(new Set());
  const waiters = useRef([]);
  const clear = useCallback(() => {
    setLevels([]);
    waiters.current.splice(0).forEach(resolve => resolve(false));
  }, []);
  useEffect(() => { clear(); seen.current.clear(); return clear; }, [uid, clear]);
  useEffect(() => {
    enabled.current = active;
    if (!active) clear();
    return () => { enabled.current = false; };
  }, [active, clear]);
  // A modal temporarily hides the queue; it must not discard an earned level.
  useEffect(() => {
    if (!levels.length) waiters.current.splice(0).forEach(resolve => resolve(true));
  }, [levels]);
  const show = useCallback((reward) => {
    if (!enabled.current) return Promise.resolve(false);
    const next = getLevelUpFeedbackLevels(reward).filter(level => !seen.current.has(level));
    next.forEach(level => seen.current.add(level));
    if (!next.length) return Promise.resolve(true);
    const done = new Promise(resolve => waiters.current.push(resolve));
    setLevels(current => [...current, ...next]);
    return done;
  }, []);
  const dismiss = useCallback(() => setLevels(current => current.slice(1)), []);
  return { level: active && !blocked ? levels[0] : null, show, dismiss, clear };
}
