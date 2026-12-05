import { useCallback, useEffect, useRef } from 'react';
import { markTierViewed } from '@/lib/progression-store';

// Only acknowledge a tier after it has actually been visible in Tier view.
export function useTierVisibility({ uid, levels, enabled }) {
  const visibleLevels = useRef(new Set());
  const timers = useRef(new Map());
  const saving = useRef(new Set());
  useEffect(() => {
    if (!enabled) {
      visibleLevels.current.clear();
    }
  }, [enabled]);
  const scan = useCallback(() => {
    if (!enabled || !uid) return;
    const isVisible = level => visibleLevels.current.has(level);
    for (const [level, timeout] of timers.current) {
      if (!isVisible(level)) { clearTimeout(timeout); timers.current.delete(level); }
    }
    levels.forEach((level) => {
      if (!isVisible(level) || timers.current.has(level) || saving.current.has(level)) return;
      timers.current.set(level, setTimeout(() => {
        timers.current.delete(level);
        saving.current.add(level);
        markTierViewed(uid, level).catch(() => { saving.current.delete(level); });
      }, 1200));
    });
  }, [enabled, levels, uid]);
  useEffect(() => {
    const pending = timers.current;
    scan();
    return () => { pending.forEach(clearTimeout); pending.clear(); };
  }, [scan]);
  useEffect(() => {
    saving.current.clear();
  }, [uid]);
  return {
    onViewableLevels: (nextLevels) => { visibleLevels.current = new Set(nextLevels); scan(); },
  };
}
