import { useCallback, useLayoutEffect, useRef } from 'react';
import { captureDexAnchor, resolveDexAnchor } from '@/lib/dex-scroll-anchor';

// One owner for scroll correction. FlashList measures changing cells before
// paint; reconcile the keyed anchor from those layouts in the same commit.
// No averaged-height jumps, timers, index retries or parallel native anchoring.
export function useDexListNavigation(listRef, rows, view) {
  const latest = useRef({ rows, view });
  latest.current = { rows, view };
  const pending = useRef(null);
  const savedViews = useRef(new Map());
  const lastRequest = useRef(null);
  const cancel = useCallback(() => { pending.current = null; lastRequest.current = null; }, []);
  const capture = useCallback((id, bulk = false) => {
    const current = latest.current;
    const continuingResize = pending.current?.view === current.view && pending.current.reason === 'resize'
      && (!id || pending.current.anchor.kind === 'intro' || pending.current.anchor.id === id);
    const anchor = continuingResize ? pending.current.anchor
      : captureDexAnchor(current.rows, listRef.current, id);
    pending.current = { view: current.view, anchor, reason: 'resize' };
    lastRequest.current = null;
    // Preserve the identities of the currently mounted cells for this layout
    // commit. This API does not start an animation; it prevents recycling the
    // anchor while the engaged window is being recalculated.
    listRef.current?.prepareForLayoutAnimationRender();
    if (bulk) listRef.current?.clearLayoutCacheOnUpdate();
    return anchor;
  }, [listRef]);
  const rememberView = useCallback(() => {
    savedViews.current.set(latest.current.view, captureDexAnchor(latest.current.rows, listRef.current));
  }, [listRef]);
  const onCommitLayoutEffect = useCallback(() => {
    const request = pending.current;
    if (!request || request.view !== latest.current.view || !listRef.current) return;
    const offset = resolveDexAnchor(request.anchor, latest.current.rows, listRef.current);
    if (offset == null) return;
    const actual = listRef.current.getAbsoluteLastScrollOffset();
    // Native scroll events may trail the layout commit. Do not enqueue the
    // same correction twice; a new measured position can still refine it.
    if (Math.abs(actual - offset) > 0.5 && lastRequest.current !== offset) {
      lastRequest.current = offset;
      if (request.anchor.kind === 'row') {
        const index = latest.current.rows.findIndex(row => row.id === request.anchor.id);
        // scrollToIndex prepares the destination render window before moving
        // the native viewport. scrollToOffset alone exposes a blank frame when
        // a bulk resize moves the anchor outside the old engaged window.
        if (index >= 0) void listRef.current.scrollToIndex({ index, viewOffset: -request.anchor.top, animated: false });
        else listRef.current.scrollToOffset({ offset: 0, animated: false });
      } else listRef.current.scrollToOffset({ offset, animated: false });
    }
  }, [listRef]);
  useLayoutEffect(() => {
    pending.current = { view, anchor: savedViews.current.get(view) || { kind: 'intro', offset: 0 } };
    lastRequest.current = null;
    onCommitLayoutEffect();
  }, [view, onCommitLayoutEffect]);
  const scrollToRow = useCallback(index => {
    const row = latest.current.rows[index];
    if (!row) return;
    pending.current = { view: latest.current.view, anchor: { kind: 'row', id: row.id, top: 12 } };
    lastRequest.current = null;
    onCommitLayoutEffect();
  }, [onCommitLayoutEffect]);
  return { capture, rememberView, scrollToRow, onCommitLayoutEffect, cancel };
}
