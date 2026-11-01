import { collection, getDocsFromServer } from 'firebase/firestore';
import { db } from './firebase-services';

// Only public catalog data is shared. Player progress is always read separately.
const requests = new Map();
export function loadCatalogSnapshot(name) {
  const cached = requests.get(name);
  if (cached && (cached.pending || Date.now() - cached.at < 60000)) return cached.promise;
  const entry = { pending: true, at: 0 };
  entry.promise = getDocsFromServer(collection(db, name)).then(snapshot => {
    entry.pending = false;
    entry.at = Date.now();
    return snapshot;
  }).catch(error => {
    if (requests.get(name) === entry) requests.delete(name);
    throw error;
  });
  requests.set(name, entry);
  return entry.promise;
}
export function prepareQuizCatalog() {
  return Promise.all([loadCatalogSnapshot('coats'), loadCatalogSnapshot('breeds')]);
}
