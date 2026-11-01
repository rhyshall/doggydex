const fs=require('fs'),assert=require('node:assert/strict'),size=require('image-size');
const {initializeApp,cert}=require('firebase-admin/app');const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const credentials=JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS||'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json','utf8'));assert.equal(credentials.project_id,'doggydex-f83a1');initializeApp({credential:cert(credentials)});const db=getFirestore();
const ids=['pembroke_welsh_corgi','shetland_sheepdog','english_springer_spaniel'],slots=['','_two','_three','_four','_five'];
async function main(){
 const source=fs.readFileSync('lib/local-image-assets.js','utf8');
 const snapshots=await Promise.all(ids.map(id=>db.collection('coats').where('breed_id','==',id).get()));
 const docs=snapshots.flatMap(s=>s.docs);assert.equal(docs.length,14);
 const changes=docs.map(d=>{const data=d.data(),patch={};for(const suffix of slots){const file=data[`img${suffix}_filename`];if(!file||!fs.existsSync('img/'+file))continue;assert(source.includes("require('../img/"+file+"')"));const dimensions=size(fs.readFileSync('img/'+file));assert(dimensions.width>0&&dimensions.height>0);patch[`image${suffix}_exists`]=true;}assert(patch.image_exists,`Missing primary: ${d.id}`);return {ref:d.ref,before:data,patch};});
 assert.equal(changes.reduce((n,c)=>n+Object.keys(c.patch).length,0),19);
 fs.writeFileSync('reports/corgi-sheltie-springer-images-backup.json',JSON.stringify(changes.map(c=>({path:c.ref.path,before:c.before})),null,2)+'\n');
 await db.runTransaction(async tx=>{const current=await tx.getAll(...changes.map(c=>c.ref));current.forEach((d,i)=>assert.deepEqual(d.data(),changes[i].before,'Concurrent coat edit'));changes.filter(c=>Object.entries(c.patch).some(([k,v])=>c.before[k]!==v)).forEach(c=>tx.update(c.ref,{...c.patch,updated_at:FieldValue.serverTimestamp()}));});
 const saved=await db.getAll(...changes.map(c=>c.ref));saved.forEach((d,i)=>Object.entries(changes[i].patch).forEach(([k,v])=>assert.equal(d.data()[k],v)));
 const p='data/dog-breeds.json',catalog=JSON.parse(fs.readFileSync(p,'utf8'));
 for(const breed of catalog.breeds.filter(b=>ids.includes(b.breed_id))){const coats=saved.filter(d=>d.data().breed_id===breed.breed_id);assert.equal(coats.length,breed.coats.length);for(const coat of breed.coats){const doc=coats.find(d=>d.id===coat.coat_name);assert(doc);const {updated_at,...data}=doc.data();Object.assign(coat,data);}assert(breed.coats.some(c=>c.coat_id===breed.default_unlock_coat&&c.image_exists));}
 fs.writeFileSync(p,JSON.stringify(catalog,null,2)+'\n');
 const report={verified:true,coatCount:saved.length,imageCount:19,coats:changes.map(c=>({id:c.ref.id,images:Object.keys(c.patch).map(flag=>c.before[flag.replace('image','img').replace('_exists','_filename')])}))};fs.writeFileSync('reports/corgi-sheltie-springer-images-applied.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.terminate());
