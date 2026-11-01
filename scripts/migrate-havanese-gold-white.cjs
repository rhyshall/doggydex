/* global __dirname, Buffer */
// Dry run by default. --write applies a collision-checked, backed-up atomic migration.
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, DocumentReference, Timestamp, GeoPoint } = require('firebase-admin/firestore');

function spelling(value) {
  return value.replace(/havanese__fawn_white/g, 'havanese__gold_white').replace(/havanese_fawn_white/g, 'havanese_gold_white');
}

function transform(value, db) {
  if (typeof value === 'string') return spelling(value);
  if (value instanceof DocumentReference) return db.doc(spelling(value.path));
  if (Array.isArray(value)) return value.map((item) => transform(item, db));
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    const newKey = spelling(key);
    if (Object.hasOwn(result, newKey)) throw new Error(`Field collision: ${key} -> ${newKey}`);
    Object.defineProperty(result, newKey, { value: transform(item, db), enumerable: true, configurable: true, writable: true });
  }
  if (result.breed_id === 'havanese' && result.color_name === 'Fawn & White') result.color_name = 'Gold & White';
  if (result.breed_id === 'havanese' && Array.isArray(result.coatColors)) result.coatColors = result.coatColors.map(color => color === 'Fawn & White' ? 'Gold & White' : color);
  return result;
}

function encode(value) {
  if (value instanceof DocumentReference) return { type: 'reference', path: value.path };
  if (value instanceof Timestamp) return { type: 'timestamp', seconds: value.seconds, nanoseconds: value.nanoseconds };
  if (value instanceof GeoPoint) return { type: 'geopoint', latitude: value.latitude, longitude: value.longitude };
  if (Buffer.isBuffer(value)) return { type: 'bytes', base64: value.toString('base64') };
  if (Array.isArray(value)) return value.map(encode);
  if (value && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]));
  return value;
}

async function scan(db) {
  const records = [];
  let collections = await db.listCollections();
  while (collections.length) {
    const next = [];
    for (const collection of collections) {

      // listDocuments includes missing ancestors that still have subcollections.
      const refs = await collection.listDocuments();
      for (let start = 0; start < refs.length; start += 20) {
        const group = refs.slice(start, start + 20);
        const [docs, children] = await Promise.all([
          db.getAll(...group), Promise.all(group.map((ref) => ref.listCollections())),
        ]);
        records.push(...docs.filter((doc) => doc.exists));
        next.push(...children.flat());
      }
    }
    collections = next;
  }
  return records;
}

async function main() {
  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.resolve(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
  const credential = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
  initializeApp({ credential: cert(credential) });
  const db = getFirestore();
  try {
    if (credential.project_id !== 'doggydex-f83a1') throw new Error('Wrong project');
    const source = await db.doc('coats/havanese__fawn_white').get();
    if (!source.exists || source.data().coat_id !== 295 || source.data().color_name !== 'Fawn & White') throw new Error('Unexpected source coat');
    const records = await scan(db);
    const paths = new Set(records.map((doc) => doc.ref.path));
    const destinations = new Set();
    const changes = [];
    for (const doc of records) {
      const destination = spelling(doc.ref.path);
      if (destinations.has(destination)) throw new Error(`Document collision at ${destination}`);
      destinations.add(destination);
      const original = doc.data();
      const updated = transform(original, db);
      if (destination !== doc.ref.path || !isDeepStrictEqual(encode(original), encode(updated))) {
        if (destination !== doc.ref.path && paths.has(destination)) throw new Error(`Destination exists: ${destination}`);
        changes.push({ doc, destination, updated });
      }
    }
    fs.writeFileSync(path.resolve(__dirname, '../temp/havanese-gold-white-plan.json'), JSON.stringify({ project: credential.project_id, scanned: records.length, changes: changes.map(({ doc, destination, updated }) => ({ from: doc.ref.path, to: destination, fields: [...new Set([...Object.keys(doc.data()), ...Object.keys(updated)])].filter((key) => !isDeepStrictEqual(encode(doc.data()[key]), encode(updated[key]))) })) }, null, 2));
    console.log(JSON.stringify({ scanned: records.length, changedDocuments: changes.length, plan: 'temp/havanese-gold-white-plan.json' }));
    if (!process.argv.includes('--write') || !changes.length) return;
    const operations = changes.reduce((sum, { doc, destination }) => sum + (doc.ref.path === destination ? 1 : 2), 0);
    if (operations > 450) throw new Error('Too many writes for this atomic migration. Split and review before applying.');
    const backupPath = path.resolve(__dirname, `../temp/havanese-gold-white-backup-${Date.now()}.json`);
    fs.writeFileSync(backupPath, JSON.stringify({ project: credential.project_id, documents: changes.map(({ doc, destination }) => ({ path: doc.ref.path, destination, updateTime: encode(doc.updateTime), data: encode(doc.data()) })) }, null, 2), { flag: 'wx' });
    await db.runTransaction(async (transaction) => {
      const current = await transaction.getAll(...changes.map(({ doc }) => doc.ref));
      current.forEach((doc, index) => {
        if (!doc.exists || !doc.updateTime.isEqual(changes[index].doc.updateTime)) throw new Error('Document changed during migration; rerun the scan.');
      });
      for (const { doc, destination, updated } of changes) {
        if (destination !== doc.ref.path) {
          transaction.create(db.doc(destination), updated);
          transaction.delete(doc.ref);
        } else transaction.set(doc.ref, updated);
      }
    });
    console.log(`Applied ${changes.length} document changes atomically. Backup: ${backupPath}`);
    const remaining = (await scan(db)).filter((doc) => doc.ref.path !== spelling(doc.ref.path) || !isDeepStrictEqual(encode(doc.data()), encode(transform(doc.data(), db))));
    if (remaining.length) throw new Error(`Verification found ${remaining.length} remaining documents.`);
    console.log('Verified: no remaining havanese__fawn_white document keys or saved references.');
  } finally { await db.terminate(); }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { spelling, transform };
