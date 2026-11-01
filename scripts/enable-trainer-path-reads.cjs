const fs = require('node:fs');
const { GoogleAuth } = require('google-auth-library');
const project = 'doggydex-f83a1';
const base = 'https://firebaserules.googleapis.com/v1/';
async function main() {
  const auth = new GoogleAuth({ keyFile: 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const client = await auth.getClient();
  const request = async (method, resource, data) => (await client.request({ method, url: base + resource, ...(data ? { data } : {}) })).data;
  const releasePath = `projects/${project}/releases/cloud.firestore`;
  const release = await request('GET', releasePath);
  const ruleset = await request('GET', release.rulesetName);
  fs.writeFileSync('temp/trainer-path-live-rules-backup.json', JSON.stringify({ release, source: ruleset.source }, null, 2));
  const files = structuredClone(ruleset.source.files);
  const file = files.find(f => f.content.includes('service cloud.firestore'));
  if (!file) throw Error('Firestore rule source not found');
  if (file.content.includes('match /trainerPaths/')) throw Error('Trainer path rules already exist; inspect before changing');
  const anchor = /(^[ \t]*)match \/breeds\/\{breedId\} \{/m;
  if (!anchor.test(file.content)) throw Error('Expected breed rule anchor not found');
  file.content = file.content.replace(anchor, (_, indent) => `${indent}match /trainerPaths/{pathId} {\n${indent}  allow read: if true;\n${indent}  allow write: if false;\n${indent}}\n\n${indent}match /breeds/{breedId} {`);
  fs.writeFileSync('temp/trainer-path-live-rules-proposed.rules', file.content);
  if (!process.argv.includes('--apply')) { console.log('Prepared narrow read-only trainerPaths rule; live rules backed up.'); return; }
  const latest = await request('GET', releasePath);
  if (latest.rulesetName !== release.rulesetName) throw Error('Live rules changed; rerun review');
  const created = await request('POST', `projects/${project}/rulesets`, { source: { files } });
  await request('PATCH', releasePath, { release: { name: releasePath, rulesetName: created.name } });
  console.log('Deployed trainerPaths read access; all other live rules preserved.');
}
main().catch(error => { console.error(error.response?.data?.error?.message || error.message); process.exitCode = 1; });
