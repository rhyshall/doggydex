const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const credentials = require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
async function main() {
  const ref = db.doc('coats/havanese__chestnut');
  const patch = {};
  for (const suffix of ['', '_two', '_three', '_four', '_five']) {
    patch[`img${suffix}_filename`] = `havanese_chestnut_white${suffix}.jpg`;
  }
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    assert(doc.exists);
    assert.equal(doc.data().coat_id, 292);
    assert.equal(doc.data().color_name, 'Chestnut & White');
    tx.update(ref, {...patch, updated_at: FieldValue.serverTimestamp()});
  });
  const saved = (await ref.get()).data();
  for (const [key,value] of Object.entries(patch)) assert.equal(saved[key],value);
  const file = 'data/dog-breeds.json';
  const catalog = JSON.parse(fs.readFileSync(file,'utf8'));
  const breed = catalog.breeds.find(b=>b.breed_id==='havanese');
  const coat = breed.coats.find(c=>c.coat_id===292);
  assert(coat);
  Object.assign(coat,patch);
  fs.writeFileSync(file,JSON.stringify(catalog,null,2)+'\n');
  assert(fs.existsSync('img/'+saved.img_filename));
  console.log(JSON.stringify({verified:true,document:ref.path,filename:saved.img_filename}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.terminate());
