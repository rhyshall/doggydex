// Usage: node scripts/add-canadian-eskimo-brown-white-coat.js
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const assert = require('node:assert/strict');
const path = require('node:path');

initializeApp({ credential: cert(require(path.resolve(
  __dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
))) });
const db = getFirestore();
const breedId = 'canadian_eskimo';
const docId = `${breedId}__brown_white`;

async function main() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRef = coatsRef.doc(docId);
  const expected = await db.runTransaction(async (transaction) => {
    const [breed, allCoats] = await Promise.all([
      transaction.get(breedRef),
      transaction.get(coatsRef),
    ]);
    assert.ok(breed.exists, 'Canadian Eskimo breed does not exist.');
    assert.ok(!allCoats.docs.some((doc) => doc.id === docId), `${docId} already exists.`);
    const maxId = allCoats.docs.reduce((max, doc) => {
      const id = doc.data().coat_id;
      return Number.isInteger(id) ? Math.max(max, id) : max;
    }, 0);
    const coatCount = allCoats.docs.filter((doc) => doc.data().breed_id === breedId).length + 1;
    const data = {
      coat_id: maxId + 1,
      coat_name: docId,
      breed_id: breedId,
      color_name: 'Brown & White',
      image_exists: false,
      image_two_exists: false,
      image_three_exists: false,
      image_four_exists: false,
      image_five_exists: false,
      img_filename: 'canadian_eskimo_brown_white.jpg',
      img_two_filename: 'canadian_eskimo_brown_white_two.jpg',
      img_three_filename: 'canadian_eskimo_brown_white_three.jpg',
      img_four_filename: 'canadian_eskimo_brown_white_four.jpg',
      img_five_filename: 'canadian_eskimo_brown_white_five.jpg',
    };
    transaction.create(coatRef, { ...data, updated_at: FieldValue.serverTimestamp() });
    transaction.update(breedRef, { coat_count: coatCount, updated_at: FieldValue.serverTimestamp() });
    return { data, coatCount };
  });
  const [breed, coat] = await db.getAll(breedRef, coatRef);
  assert.ok(coat.exists);
  const { updated_at, ...data } = coat.data();
  assert.ok(updated_at);
  assert.deepEqual(data, expected.data);
  const linkedCoats = await coatsRef.where('breed_id', '==', breedId).get();
  assert.equal(linkedCoats.size, expected.coatCount);
  assert.equal(breed.data().coat_count, expected.coatCount);
  console.log(JSON.stringify({ verified: true, document: docId, coat_id: data.coat_id,
    color_name: data.color_name, coat_count: breed.data().coat_count }, null, 2));
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
}).finally(() => db.terminate());
