import { useEffect, useRef } from 'react';
import { isAdPrivacyBusy, prepareInterstitial, recordCompletedQuiz, reportAdQuizActivity, showInterstitialAtTransition } from '@/lib/interstitial-ads';

export function useInterstitialTransition({ runId, completed, safe, focused, uid, blockedReason }) {
  const current = useRef({ safe, focused, uid });
  current.current = { safe, focused, uid };
  const mounted = useRef(true), busy = useRef(false), transitionEpoch = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (completed) void recordCompletedQuiz(runId).catch(() => {});
  }, [completed, runId]);
  useEffect(() => {
    reportAdQuizActivity({ completed, focused, blockedReason });
  }, [completed, focused, blockedReason]);
  useEffect(() => {
    let valid = true;
    const epoch = transitionEpoch.current;
    if (safe) void prepareInterstitial(() => valid && epoch === transitionEpoch.current
      && mounted.current && current.current.safe && current.current.uid === uid).catch(() => {});
    return () => { valid = false; };
  }, [safe, uid, runId]);
  return async (navigate) => {
    if (busy.current || isAdPrivacyBusy()) return;
    busy.current = true;
    transitionEpoch.current += 1;
    const account = current.current.uid;
    try {
      try {
        const ad = showInterstitialAtTransition(() => mounted.current && current.current.safe && current.current.uid === account);
        if (ad) await ad;
      } catch { /* Optional ads must never prevent the original navigation. */ }
      if (mounted.current && current.current.focused && current.current.uid === account) await navigate();
    } finally { busy.current = false; }
  };
}
