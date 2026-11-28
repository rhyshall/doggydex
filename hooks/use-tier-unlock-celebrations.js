import { eligibleTier } from '@/lib/trainer-path-rules';
import { useCallback, useEffect, useRef, useState } from 'react';

// One queue owns the interruption. The caller resumes only after every Continue.
export function useTierUnlockCelebrations(uid, active) {
  const [current, setCurrent] = useState(null);
  const pending = useRef(null);
  const enabled = useRef(false);
  const cancel = useCallback(() => {
    pending.current?.resolve(false);
    pending.current = null;
    setCurrent(null);
  }, []);
  useEffect(() => {
    enabled.current = active;
    if (!active) cancel();
    return () => { enabled.current = false; cancel(); };
  }, [uid, active, cancel]);
  const show = useCallback((reward) => {
    if (!enabled.current) return Promise.resolve(false);
    const entries = (reward?.tierUnlocks || []).map((tier) => ({ ...tier, level: reward.level, rank: reward.rank }));
    if (reward?.previousLevel && eligibleTier(reward.previousLevel) < 6 && eligibleTier(reward.level) >= 6) entries.push({ exploration: true, unlockLevel: 'exploration' });
    if (!entries.length) return Promise.resolve(true);
    const key = tier => tier.unlockLevel ?? tier.tierNumber;
    if (pending.current) {
      for (const entry of entries) {
        if (!pending.current.keys.has(key(entry))) {
          pending.current.keys.add(key(entry));
          pending.current.entries.push(entry);
        }
      }
      return pending.current.promise;
    }
    let resolve;
    const promise = new Promise((done) => { resolve = done; });
    pending.current = { entries, keys: new Set(entries.map(key)), resolve, promise };
    setCurrent(entries[0]);
    return promise;
  }, []);
  const advance = useCallback(() => {
    const queue = pending.current;
    if (!queue) return;
    queue.entries.shift();
    if (queue.entries.length) setCurrent(queue.entries[0]);
    else {
      pending.current = null;
      setCurrent(null);
      queue.resolve(true);
    }
  }, []);
  return { current, show, advance, cancel };
}
