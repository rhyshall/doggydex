import { useEffect, useRef, useState } from 'react';
import { futureDiscoverySync as queue } from '@/lib/future-discovery-store';
import { confirmedDiscoveryView, createFuturePick, futureRunId, futureView } from '@/lib/future-discovery-flow';

export function useFutureDiscovery(uid, profile) {
  const [, refresh] = useState(0);
  const [localError, setLocalError] = useState(null);
  const live = useRef(null);
  useEffect(() => {
    let mounted = true;
    const unsubscribe = queue.subscribe(() => { if (mounted) refresh(n => n + 1); });
    queue.restore(uid).then(() => { if (mounted) queue.wake(uid); }).catch(error => {
      if (mounted) setLocalError(error.message);
    });
    return () => { mounted = false; unsubscribe(); };
  }, [uid]);
  const snapshot = queue.snapshot(uid);
  const writes = queue.pendingWrites(uid);
  const operations = [...snapshot.receipts.map(r => ({ ...r.operation, view: r.reward.view || (r.reward.profile ? confirmedDiscoveryView(r.operation.view, r.reward.profile) : r.operation.view) })), ...snapshot.pending, ...writes];
  const view = futureView(profile, operations);
  live.current = view;
  const runId = futureRunId(profile);
  const pending = snapshot.pending.some(op => op.runId === runId) || writes.some(op => op.runId === runId);
  const lastReceipt = snapshot.receipts.filter(r => r.operation.runId === runId).at(-1);
  const savedProfile = lastReceipt?.reward.profile || profile;
  const savedIds = savedProfile.trainerPathState.selections.filter(s => s.phase === profile.trainerPathState.phase).map(s => s.breedId);
  const confirmed = !pending && view.selectedIds.every(id => savedIds.includes(id));
  function choose(slot) {
    if (!snapshot.ready) return false;
    const operation = createFuturePick(uid, live.current, slot);
    if (!operation) return false;
    // Claim synchronously before another tap; neither storage nor Firebase blocks paint.
    live.current = operation.view;
    setLocalError(null);
    void queue.enqueue(operation).catch(() => setLocalError('Could not save on this device. Tap Retry before leaving.'));
    refresh(n => n + 1);
    return true;
  }
  async function retry() {
    setLocalError(null);
    try { await queue.restore(uid); await queue.flushPersistence(uid); queue.wake(uid); }
    catch { setLocalError('Could not save on this device. Please try again.'); }
    refresh(n => n + 1);
  }
  return { ...view, ready: snapshot.ready, pending, confirmed, savedProfile, choose, retry,
    error: localError || snapshot.error };
}
