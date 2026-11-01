// Targeted repair: preserve all deployed rules outside leaderboardRecords.
const fs = require('node:fs');
const { GoogleAuth, OAuth2Client } = require('google-auth-library');
async function main() {
  const project = 'doggydex-f83a1';
  let client = await new GoogleAuth({ keyFile: 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
  if (process.argv.includes('--cli-account')) {
    const auth = require('firebase-tools/lib/auth');
    const account = auth.getGlobalDefaultAccount();
    if (!account) throw Error('Firebase CLI login required');
    const token = await auth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform']);
    client = new OAuth2Client();
    client.setCredentials({ access_token: token.access_token });
  }
  const request = async (method, url, data) => (await client.request({ method, url, ...(data ? { data } : {}) })).data;
  const rulesBase = 'https://firebaserules.googleapis.com/v1/';
  const releasePath = `projects/${project}/releases/cloud.firestore`;
  const release = await request('GET', rulesBase + releasePath);
  const original = await request('GET', rulesBase + release.rulesetName);
  const files = structuredClone(original.source.files);
  const file = files.find(f => f.content.includes('service cloud.firestore'));
  const local = fs.readFileSync('firestore.rules', 'utf8');
  const rule = local.match(/    match \/leaderboardRecords\/\{userId\} \{[\s\S]*?\n    \}/)[0];
  const needsRule = !file.content.includes('match /leaderboardRecords/');
  if (needsRule) file.content = file.content.replace('    match /usernames/', `${rule}\n\n    match /usernames/`);
  fs.writeFileSync('temp/leaderboard-rules-proposed.rules', file.content);
  const indexes = require('../firestore.indexes.json').indexes.filter(i => i.collectionGroup === 'leaderboardRecords');
  if (!process.argv.includes('--apply')) { console.log(`Prepared eligible-player read rule and ${indexes.length} leaderboard indexes.`); return; }
  const indexBase = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/collectionGroups/leaderboardRecords/indexes`;
  const existing = (await request('GET', indexBase)).indexes || [];
  for (const index of process.argv.includes('--rules-only') ? [] : indexes) {
    if (existing.some(i => i.name.includes('/leaderboardRecords/') && JSON.stringify(i.fields) === JSON.stringify(index.fields))) continue;
    await request('POST', indexBase, { queryScope: index.queryScope, fields: index.fields });
    console.log(`Created index: ${index.fields.map(f => f.fieldPath).join(', ')}`);
  }
  if (needsRule) {
    if ((await request('GET', rulesBase + releasePath)).rulesetName !== release.rulesetName) throw Error('Live rules changed; rerun against latest version.');
    fs.writeFileSync('temp/leaderboard-rules-applied-backup.json', JSON.stringify({ release, source: original.source }, null, 2));
    const ruleset = await request('POST', rulesBase + `projects/${project}/rulesets`, { source: { files } });
    await request('PATCH', rulesBase + releasePath, { release: { name: releasePath, rulesetName: ruleset.name } });
    console.log('Enabled leaderboard reads for eligible signed-in players; client writes remain denied.');
  }
}
main().catch(e => { console.error(e.response?.data?.error?.message || e.message); process.exitCode = 1; });
