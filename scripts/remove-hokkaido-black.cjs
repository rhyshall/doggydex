const fs=require('fs');
const assert=require('node:assert/strict');
const {initializeApp,cert}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const credentials=JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json','utf8'));
assert.equal(credentials.project_id,'doggydex-f83a1');
initializeApp({credential:cert(credentials)});
const db=getFirestore();
async function main(){
 const breedRef=db.doc('breeds/hokkaido'),coatRef=db.doc('coats/hokkaido__black');
 await db.runTransaction(async tx=>{
  const [breed,coat,coats]=await Promise.all([tx.get(breedRef),tx.get(coatRef),tx.get(db.collection('coats').where('breed_id','==','hokkaido'))]);
  assert(breed.exists);assert(coat.exists,'Black coat already absent');
  assert.equal(coat.data().color_name,'Black');assert.equal(coat.data().breed_id,'hokkaido');
  assert.notEqual(breed.data().default_unlock_coat,coat.data().coat_id);
  const remaining=coats.docs.filter(d=>d.id!==coatRef.id);
  assert.deepEqual(remaining.map(d=>d.data().color_name).sort(),['White','Red','Sesame','Black & Tan','Brindle'].sort());
  fs.writeFileSync('reports/hokkaido-black-removal-backup.json',JSON.stringify({breed:breed.data(),coat:coat.data()},null,2)+'\n');
  tx.delete(coatRef);
  tx.update(breedRef,{coat_count:remaining.length,coat_colors:breed.data().coat_colors.filter(c=>c!=='Black'),updated_at:FieldValue.serverTimestamp()});
 });
 const [breed,coat,coats]=await Promise.all([breedRef.get(),coatRef.get(),db.collection('coats').where('breed_id','==','hokkaido').get()]);
 assert(!coat.exists);assert.equal(breed.data().coat_count,5);assert.equal(coats.size,5);assert(coats.docs.some(d=>d.data().color_name==='Black & Tan'));
 const p='data/dog-breeds.json',catalog=JSON.parse(fs.readFileSync(p,'utf8'));const b=catalog.breeds.find(b=>b.breed_id==='hokkaido');assert(b);
 b.coats=b.coats.filter(c=>c.coat_name!=='hokkaido__black');assert.equal(b.coats.length,5);
 b.coat_count=b.coatCount=5;for(const key of ['coat_colors','coatColors'])b[key]=b[key].filter(c=>c!=='Black');
 fs.writeFileSync(p,JSON.stringify(catalog,null,2)+'\n');
 const report={verified:true,removed:coatRef.path,coatCount:coats.size,remaining:coats.docs.map(d=>d.data().color_name)};
 fs.writeFileSync('reports/hokkaido-black-removal-applied.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.terminate());
