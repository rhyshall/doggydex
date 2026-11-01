// Apply only the deletion barrier/status rule to the current production rules.
// Do not publish unrelated local progression-rule changes.
const fs = require('node:fs');
const { GoogleAuth } = require('google-auth-library');
async function main() {
  const client = await new GoogleAuth({ keyFile: 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
  const prefix = 'https://firebaserules.googleapis.com/v1/';
  const request = async (method, name, data) => (await client.request({ method, url: prefix + name, ...(data ? { data } : {}) })).data;
  const releasePath = 'projects/doggydex-f83a1/releases/cloud.firestore';
  const release = await request('GET', releasePath);
  const original = await request('GET', release.rulesetName);
  const files = structuredClone(original.source.files);
  const file = files.find(f => f.content.includes('service cloud.firestore'));
  if (file.content.includes('match /accountDeletionJobs/')) { console.log('Deletion rules already deployed; no changes.'); return; }
  const oldHelper = /function isSignedIn\(\) \{\s*return request.auth != null;\s*\}/;
  if (!oldHelper.test(file.content)) throw Error('Live sign-in helper differs; review required');
  const replacement = `function isSignedIn() {
      return request.auth != null
        && !exists(/databases/$(database)/documents/accountDeletionJobs/$(request.auth.uid));
    }

    match /accountDeletionJobs/{userId} {
      allow get: if request.auth != null && request.auth.uid == userId;
      allow list, write: if false;
    }`;
  file.content = file.content.replace(oldHelper, replacement);
  fs.writeFileSync('temp/account-deletion-rules-backup.json', JSON.stringify({ release, source: original.source }, null, 2));
  fs.writeFileSync('temp/account-deletion-rules-proposed.rules', file.content);
  if (!process.argv.includes('--apply')) { console.log('Prepared deletion-only rule change; all other live rules preserved.'); return; }
  if ((await request('GET', releasePath)).rulesetName !== release.rulesetName) throw Error('Rules changed during review');
  const ruleset = await request('POST', 'projects/doggydex-f83a1/rulesets', { source: { files } });
  await request('PATCH', releasePath, { release: { name: releasePath, rulesetName: ruleset.name } });
  console.log('Deployed deletion barrier and owner-only status reads.');
}
main().catch(error => { console.error(error.response?.data?.error?.message || error.message); process.exitCode = 1; });
