const fs=require('fs'),assert=require('node:assert/strict'),size=require('image-size');
const {initializeApp,cert}=require('firebase-admin/app');const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const filename='labrador_retriever_black_three.jpg';const dimensions=size(fs.readFileSync('img/'+filename));assert(dimensions.width>0&&dimensions.height>0);
const credentials=JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS||'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json','utf8'));assert.equal(credentials.project_id,'doggydex-f83a1');initializeApp({credential:cert(credentials)});const db=getFirestore();
async function main(){
 const matches=await db.collection('coats').where('breed_id','==','labrador_retriever').get();const docs=matches.docs.filter(d=>d.data().color_name==='Black');assert.equal(docs.length,1);const ref=docs[0].ref;
 const patch={img_three_filename:filename,image_three_exists:true};
 await db.runTransaction(async tx=>{const snap=await tx.get(ref);assert.equal(snap.data().color_name,'Black');fs.writeFileSync('reports/labrador-black-third-image-backup.json',JSON.stringify({path:ref.path,before:snap.data()},null,2)+'\n');tx.update(ref,{...patch,updated_at:FieldValue.serverTimestamp()});});
 const saved=(await ref.get()).data();for(const [key,value]of Object.entries(patch))assert.equal(saved[key],value);
 const p='data/dog-breeds.json',catalog=JSON.parse(fs.readFileSync(p,'utf8'));const coats=catalog.breeds.flatMap(b=>b.coats||[]).filter(c=>c.breed_id==='labrador_retriever'&&c.color_name==='Black');assert.equal(coats.length,1);Object.assign(coats[0],patch);fs.writeFileSync(p,JSON.stringify(catalog,null,2)+'\n');
 console.log(JSON.stringify({verified:true,coat:ref.id,...patch,dimensions},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.terminate());
