import { loadCatalogSnapshot, prepareQuizCatalog } from './catalog-snapshots';
import { httpsCallable } from 'firebase/functions';
import { collection, doc, getDocsFromServer, getDocFromServer } from 'firebase/firestore';
import { auth, db, functions } from './firebase-services';
import { getLocalImgAsset } from './local-image-assets';
import { config, installTrainerPathConfig } from './trainer-path-rules';
import { decodeTrainerPaths } from './trainer-path-config';
import { buildTrainerCatalog } from './default-coats';
import bundledCatalog from '../data/dog-breeds.json';
import { getLoadedTrainerProfile } from '@/hooks/use-trainer-profile';

let configurationPromise;
export function loadTrainerPathConfiguration() {
  if (!configurationPromise) configurationPromise = (async () => {
    try {
      const [paths, breeds] = await Promise.all([
        getDocsFromServer(collection(db, 'trainerPaths')),
        loadCatalogSnapshot('breeds'),
      ]);
      installTrainerPathConfig(decodeTrainerPaths(
        Object.fromEntries(paths.docs.map(d => [d.id, d.data()])),
        Object.fromEntries(breeds.docs.map(d => [d.data().breed_id || d.id, d.data()])),
      ));
      return 'firestore';
    } catch (error) {
      configurationPromise = null;
      if (['unavailable', 'deadline-exceeded', 'firestore/unavailable', 'firestore/deadline-exceeded'].includes(error.code)) return 'offline';
      throw error;
    }
  })();
  return configurationPromise;
}

const catalogRequests = new Map();
export function loadTrainerPathCatalog() {
  const uid = auth.currentUser?.uid || 'guest';
  const cached = catalogRequests.get(uid);
  if (cached && (cached.pending || Date.now() - cached.at < 60000)) return cached.promise;
  const entry = { pending: true, at: 0, promise: null };
  entry.promise = fetchTrainerPathCatalog().then(catalog => {
    entry.pending = false;
    entry.at = Date.now();
    return catalog;
  }).catch(error => {
    if (catalogRequests.get(uid) === entry) catalogRequests.delete(uid);
    throw error;
  });
  catalogRequests.set(uid, entry);
  return entry.promise;
}
async function fetchTrainerPathCatalog() {
  await loadTrainerPathConfiguration();
  let snapshots;
  try {
    const [coats, breeds] = await prepareQuizCatalog();
    snapshots = [breeds, coats];
  } catch (error) {
    if (!['unavailable', 'deadline-exceeded', 'firestore/unavailable', 'firestore/deadline-exceeded'].includes(error.code)) throw error;
    return buildTrainerCatalog(bundledCatalog.breeds, bundledCatalog.breeds.flatMap(b => b.coats || []), config, getLocalImgAsset, true);
  }
  const [breeds, coats] = snapshots;
  return buildTrainerCatalog(
    breeds.docs.map(d => ({ ...d.data(), breed_id: d.data().breed_id || d.id })),
    coats.docs.map(d => ({ ...d.data(), documentId: d.id })), config, getLocalImgAsset,
  );
}
export async function advanceTrainerPath(uid, action, onLegendaryDiscovery) {
  let timer;
  try {
    return await Promise.race([
      saveTrainerPath(uid, action, onLegendaryDiscovery),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Saving is taking too long. Please check your connection and tap Retry. Your progress will not be awarded twice.')), 25000); }),
    ]);
  } finally { clearTimeout(timer); }
}
async function saveTrainerPath(uid, action, onLegendaryDiscovery) {
  if (auth.currentUser?.uid !== uid) throw new Error('Please sign in again.');
  const { data: result } = await httpsCallable(functions, 'trainerPathAction', { timeout: 25000 })(JSON.parse(JSON.stringify(action)));
  if (auth.currentUser?.uid !== uid) throw new Error('Account changed while saving your progress.');
  // The callable only returns after committing; a subsequent profile refresh
  // failure must not discard an already-earned celebration.
  if (!result.duplicate && result.legendaryBreedIds?.length) onLegendaryDiscovery?.(result.legendaryBreedIds);
  // The live listener often receives the commit before the callable returns.
  // A no-op response can also mean a stale request. Reuse an equal revision
  // only when the server explicitly confirms it is still current.
  const loaded = Number.isInteger(action.revision) ? getLoadedTrainerProfile(uid) : null;
  const loadedRevision = loaded?.trainerPathState?.revision;
  // Class acknowledgements only change trainerPathState. Apply the committed
  // state to its exact cached base, avoiding a second network round trip. Never
  // merge onto an older/different revision or infer success before the commit.
  if (action.type === 'ack-class-completion' && result.ok === true
    && Number.isInteger(result.previousProfileRevision)
    && result.profileRevision === result.previousProfileRevision + 1
    && result.trainerPathState?.revision === result.profileRevision
    && loadedRevision === result.previousProfileRevision) {
    return { ...loaded, trainerPathState: result.trainerPathState };
  }
  if (Number.isInteger(action.revision) && ((!result.duplicate && loadedRevision > action.revision)
    || result.duplicate === true && Number.isInteger(result.profileRevision) && loadedRevision >= result.profileRevision)) return loaded;
  const profile = (await getDocFromServer(doc(db, 'users', uid))).data();
  if (auth.currentUser?.uid !== uid) throw new Error('Account changed while saving your progress.');
  if (!profile) throw new Error('Could not confirm your saved progress. Please tap Retry.');
  return profile;
}
// This run's eligibility is frozen by the server at start, including when the
// player unlocks Tier 4 during this run. Never store tokens across users/runs.
let session = null;
export async function startTrainerQuiz(uid) {
  if (auth.currentUser?.uid !== uid) throw new Error('Please sign in again.');
  const result = (await httpsCallable(functions, 'startTrainerQuiz')({ uid })).data;
  if (auth.currentUser?.uid !== uid) throw new Error('Account changed while starting this quiz.');
  session = { uid, ...result }; return session;
}
export function clearTrainerQuiz() { session = null; }
export function currentTrainerQuiz(uid) { return session?.uid === uid ? session : null; }
export async function saveTrainerAnswer(action) {
  const active = action.trainerSession === undefined ? currentTrainerQuiz(action.uid) : action.trainerSession;
  if (auth.currentUser?.uid !== action.uid) throw new Error('Please sign in again to sync this quiz.');
  if (!active) throw new Error('Please restart this quiz to reconnect.');
  const { trainerSession: _session, ...payload } = action;
  return (await httpsCallable(functions, 'trainerCorrectAnswer', { timeout: 25000 })({ ...payload, sessionId: active.id })).data;
}
export async function finishTrainerQuiz(uid, active = currentTrainerQuiz(uid), expectedCorrectCount) {
  if (auth.currentUser?.uid !== uid) throw new Error('Please sign in again to sync this quiz.');
  if (!active) return { eligible: false };
  return (await httpsCallable(functions, 'finishTrainerQuiz', { timeout: 25000 })({ uid, sessionId: active.id, ...(expectedCorrectCount == null ? {} : { expectedCorrectCount }) })).data;
}
