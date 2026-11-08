import { breedTier, transition } from './trainer-path-rules';
import { classCardIds } from './onboarding-class-cards';

export function futureRunId(profile) {
  return `${profile.trainerPathState.phase}:${profile.firstDiscovery?.breedId}:${profile.trainerPathState.offer.breedIds.join(',')}`;
}

export function futureView(profile, operations = []) {
  const runId = futureRunId(profile);
  const latest = operations.filter(op => op.runId === runId)
    .sort((a, b) => (b.actions?.find(action => action.type === 'pick')?.revision ?? b.view.profile.trainerPathState.revision)
      - (a.actions?.find(action => action.type === 'pick')?.revision ?? a.view.profile.trainerPathState.revision))[0];
  if (latest) return latest.view;
  const selectedIds = profile.trainerPathState.selections.filter(s => s.phase === profile.trainerPathState.phase).map(s => s.breedId);
  return { profile, selectedIds, ids: profile.trainerPathState.phase === 'future' ? classCardIds(profile.trainerPathState.offer.breedIds, selectedIds) : profile.trainerPathState.offer.breedIds };
}

// Select from the existing shuffled offer. The third pick retains the same
// early-tier guarantee and uniform candidate choice as the authoritative rules.
// Persist the resolved identity, so offline retries never reroll a revealed dog.
export function createFuturePick(uid, view, visibleSlot, random = Math.random, now = Date.now) {
  let profile = view.profile;
  let state = profile.trainerPathState;
  let id = view.ids[visibleSlot];
  if (!id || view.selectedIds.includes(id) || view.selectedIds.length >= state.choiceTarget) return null;
  const before = [];
  const progress = Object.fromEntries((profile.ownedBreedIds || []).map(owned => [owned, { discovered: true }]));
  const apply = action => {
    const result = transition(profile, progress, action);
    if (!result) throw Error('Your discovery cards changed. Please reopen onboarding.');
    result.grants.forEach(granted => { progress[granted] = { discovered: true }; });
    profile = { ...profile, ...result.patch };
    state = profile.trainerPathState;
  };
  // Resume an interrupted reveal from an older app without a separate UI wait.
  if (state.stage === 'reveal') {
    const action = { type: 'continue', revision: state.revision };
    before.push(action); apply(action);
  }
  const early = candidate => [2, 3].includes(breedTier(profile.selectedTrainerPath, candidate));
  if (state.phase === 'future' && view.selectedIds.length === state.choiceTarget - 1 && !view.selectedIds.some(early) && !early(id)) {
    const candidates = state.offer.breedIds.filter(candidate => !progress[candidate]?.discovered && early(candidate));
    if (candidates.length) id = candidates[Math.floor(random() * candidates.length)];
  }
  const pick = { type: 'pick', revision: state.revision, slot: state.offer.breedIds.indexOf(id) };
  apply(pick);
  const actions = [...before, pick];
  const selectedIds = [...view.selectedIds, id];
  if (selectedIds.length < state.choiceTarget) {
    const action = { type: 'continue', revision: state.revision };
    actions.push(action); apply(action);
  }
  // Only hidden identities may move; already revealed cards keep their slots.
  const ids = [...view.ids];
  const displaced = ids[visibleSlot], replacementSlot = ids.indexOf(id);
  if (replacementSlot >= 0) ids[replacementSlot] = displaced;
  ids[visibleSlot] = id;
  const runId = futureRunId(profile);
  return { uid, runId, id: `${runId}:${pick.revision}`, kind: 'future-pick',
    createdAt: now(), actions, breedId: id, view: { ids, selectedIds, profile } };
}

// Receipts must describe the committed result, not retain a speculative prefix.
export function confirmedDiscoveryView(view, profile) {
  const phase = view.profile.trainerPathState.phase;
  const selectedIds = profile.trainerPathState.selections.filter(s => s.phase === phase).map(s => s.breedId);
  const ids = [...view.ids];
  selectedIds.forEach((id, index) => {
    if (ids.includes(id)) return;
    const predictedSlot = ids.indexOf(view.selectedIds[index]);
    const slot = predictedSlot >= 0 && !selectedIds.includes(ids[predictedSlot])
      ? predictedSlot : ids.findIndex(candidate => !selectedIds.includes(candidate));
    if (slot >= 0) ids[slot] = id;
  });
  return { ids, selectedIds, profile };
}

export async function sendFuturePick(operation, advance) {
  const phase = operation.view.profile.trainerPathState.phase;
  const expectedCount = operation.view.selectedIds.length;
  let saved = await advance(operation.uid, operation.actions[0]);
  const selected = () => saved.trainerPathState.selections.filter(s => s.phase === phase).map(s => s.breedId);
  // A timed-out request may already have committed, or a saved revision may
  // have moved on. Retry the intent against current state, never a stale slot.
  for (let attempt = 0; attempt < 3; attempt++) {
    let state = saved.trainerPathState;
    if (state.phase !== phase || selected().includes(operation.breedId) || selected().length >= expectedCount) break;
    if (state.stage === 'reveal' && selected().length < state.choiceTarget) {
      saved = await advance(operation.uid, { type: 'continue', revision: state.revision });
      state = saved.trainerPathState;
    }
    if (state.phase !== phase || state.stage !== 'pick') break;
    const slot = state.offer.breedIds.indexOf(operation.breedId);
    if (slot < 0 || saved.ownedBreedIds?.includes(operation.breedId)) break;
    saved = await advance(operation.uid, { type: 'pick', revision: state.revision, slot });
  }
  const state = saved.trainerPathState;
  if (state.phase === phase && selected().length < expectedCount && !selected().includes(operation.breedId)) {
    throw Error('Your selection has not finished saving. Please retry.');
  }
  // Keep the round open for another pick, but never auto-advance the final
  // celebration or repeat an already-applied Continue during crash recovery.
  if (state.phase === phase && state.stage === 'reveal' && selected().length < state.choiceTarget) {
    saved = await advance(operation.uid, { type: 'continue', revision: state.revision });
  }
  return { profile: saved, view: confirmedDiscoveryView(operation.view, saved) };
}
