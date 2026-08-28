// Correct wirehaired_dachsund to wirehaired_dachshund across the breed and coats.
// Usage: node scripts/correct-wirehaired-dachshund-spelling.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const oldBreedId = 'wirehaired_dachsund';
const newBreedId = 'wirehaired_dachshund';
const coatSuffixes = ['wild_boar', 'wheaten', 'red', 'black_tan', 'chocolate_tan'];

async function correctSpelling() {
  const breedsRef = db.collection('breeds');
  const coatsRef = db.collection('coats');
  const oldBreedRef = breedsRef.doc(oldBreedId);
  const newBreedRef = breedsRef.doc(newBreedId);
  const oldCoatRefs = coatSuffixes.map((suffix) => coatsRef.doc(`${oldBreedId}__${suffix}`));
  const newCoatRefs = coatSuffixes.map((suffix) => coatsRef.doc(`${newBreedId}__${suffix}`));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(
      oldBreedRef,
      newBreedRef,
      ...oldCoatRefs,
      ...newCoatRefs,
    );
    const oldBreedSnapshot = snapshots[0];
    const newBreedSnapshot = snapshots[1];
    const oldCoatSnapshots = snapshots.slice(2, 2 + coatSuffixes.length);
    const newCoatSnapshots = snapshots.slice(2 + coatSuffixes.length);

    if (!oldBreedSnapshot.exists) throw new Error(`Source breed '${oldBreedId}' does not exist.`);
    if (newBreedSnapshot.exists) throw new Error(`Destination breed '${newBreedId}' already exists.`);
    oldCoatSnapshots.forEach((snapshot, index) => {
      if (!snapshot.exists) throw new Error(`Source coat '${oldCoatRefs[index].id}' does not exist.`);
    });
    newCoatSnapshots.forEach((snapshot, index) => {
      if (snapshot.exists) throw new Error(`Destination coat '${newCoatRefs[index].id}' already exists.`);
    });

    transaction.set(newBreedRef, {
      ...oldBreedSnapshot.data(),
      breed_id: newBreedId,
      thumbnail: `${newBreedId}_thumb.jpg`,
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(oldBreedRef);

    coatSuffixes.forEach((suffix, index) => {
      const newCoatName = `${newBreedId}__${suffix}`;
      transaction.set(newCoatRefs[index], {
        ...oldCoatSnapshots[index].data(),
        breed_id: newBreedId,
        coat_name: newCoatName,
        img_filename: `${newBreedId}_${suffix}.jpg`,
        img_two_filename: `${newBreedId}_${suffix}_two.jpg`,
        updated_at: FieldValue.serverTimestamp(),
      });
      transaction.delete(oldCoatRefs[index]);
    });
  });

  const verificationSnapshots = await Promise.all([
    oldBreedRef.get(),
    newBreedRef.get(),
    ...oldCoatRefs.map((ref) => ref.get()),
    ...newCoatRefs.map((ref) => ref.get()),
  ]);
  const oldDocumentsRemaining = verificationSnapshots
    .slice(0, 1)
    .concat(verificationSnapshots.slice(2, 2 + coatSuffixes.length))
    .filter((snapshot) => snapshot.exists).length;
  const newDocuments = [
    verificationSnapshots[1],
    ...verificationSnapshots.slice(2 + coatSuffixes.length),
  ];

  console.log('Old misspelled documents remaining:', oldDocumentsRemaining);
  newDocuments.forEach((snapshot) => console.log(snapshot.id, snapshot.data()));
}

correctSpelling().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
