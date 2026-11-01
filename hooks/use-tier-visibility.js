import { useCallback, useEffect, useRef } from 'react';
import { markTierViewed } from '@/lib/progression-store';

// Only acknowledge a tier after it has actually been visible in Tier view.
export function useTierVisibility({ uid, levels, enabled }) {
  const offsets = useRef(new Map());
  const viewport = useRef({ y: 0, height: 0 });
  const timers = useRef(new Map());
  const saving = useRef(new Set());
  useEffect(() => {
    if (!enabled) {
      offsets.current.clear();
      viewport.current.y = 0;
    }
  }, [enabled]);
  const scan = useCallback(() => {
    if (!enabled || !uid) return;
    const entries = [...offsets.current].sort((a, b) => a[1] - b[1]);
    const isVisible = (level) => {
      const index = entries.findIndex(([rank]) => rank === level);
      if (index < 0 || viewport.current.height <= 0) return false;
      const start = entries[index][1] - 60;
      const end = (entries[index + 1]?.[1] ?? Infinity) - 60;
      return start < viewport.current.y + viewport.current.height && end > viewport.current.y;
    };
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
    onBreedLayout: (level, event) => { offsets.current.set(level, event.nativeEvent.layout.y); scan(); },
    onLayout: (event) => { viewport.current.height = event.nativeEvent.layout.height; scan(); },
    onScroll: (event) => { viewport.current = { y: event.nativeEvent.contentOffset.y, height: event.nativeEvent.layoutMeasurement.height }; scan(); },
  };
}
