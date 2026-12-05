const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('lib/username-validation.js', 'utf8').replace(/export /g, '');
const validation = vm.runInNewContext(`${source}\n({ getUsernameValidationError, BLOCKED_USERNAME_PATTERN, BLOCKED_USERNAME_TOKEN_PATTERN, INVALID_USERNAME_ERROR_CODE, INAPPROPRIATE_USERNAME_MESSAGE })`);
const { getUsernameValidationError: validate } = validation;
const cases = require('./username-test-cases.cjs');
for (const name of cases.allowed) assert.equal(validate(name), null, 'Allowed: ' + name);
for (const name of cases.blocked) assert.equal(validate(name), validation.INAPPROPRIATE_USERNAME_MESSAGE, 'Blocked: ' + name);
for (const name of cases.invalid) assert.ok(validate(name));

const rules = fs.readFileSync('firestore.rules', 'utf8');
assert.equal(rules.match(/let blocked = '([^']+)'/)[1], validation.BLOCKED_USERNAME_PATTERN);
assert.equal(rules.match(/let tokens = '([^']+)'/)[1], validation.BLOCKED_USERNAME_TOKEN_PATTERN);

// Invalid names must fail before any Firebase reads or profile/index writes.
const store = fs.readFileSync('lib/user-store.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const api = vm.runInNewContext(`${store}\n({ isUsernameAvailable, setUserProfileUsername })`, {
  ...validation, db: {}, console,
});
(async () => {
  for (const name of [...cases.blocked, 'ab', 'dog trainer']) {
    assert.equal(await api.isUsernameAvailable(name), false);
    await assert.rejects(api.setUserProfileUsername({ uid: 'test-user' }, name), { code: 'username/invalid' });
  }
  // Run the actual account rename handler, including its friendly error path.
  const account = fs.readFileSync('app/account.jsx', 'utf8');
  const save = account.slice(account.indexOf('  async function saveUsername()'), account.indexOf('  async function changePassword()'));
  let feedback, writes = 0;
  const bindings = {
    ...validation, username: '', user: { uid: 'test-user' },
    setUsernameFeedback: value => { feedback = value; }, setSavingUsername() {},
    setUserProfileUsername: async () => { writes++; return 'Classic'; },
    updateProfile: async () => {}, setUsername() {}, setSavedUsername() {}, setEditingUsername() {},
    USERNAME_TAKEN_ERROR_CODE: 'username/taken',
  };
  const context = vm.createContext(bindings);
  vm.runInContext(save, context);
  for (const name of cases.blocked) {
    context.username = name;
    await context.saveUsername();
    assert.equal(feedback.text, validation.INAPPROPRIATE_USERNAME_MESSAGE, `Account rename: ${name}`);
  }
  assert.equal(writes, 0, 'Account rejects offensive names before any writes');
  context.username = 'Classic';
  await context.saveUsername();
  assert.equal(writes, 1); assert.equal(feedback.type, 'success');
  context.setUserProfileUsername = async () => { throw Object.assign(new Error(validation.INAPPROPRIATE_USERNAME_MESSAGE), { code: validation.INVALID_USERNAME_ERROR_CODE }); };
  await context.saveUsername();
  assert.equal(feedback.text, validation.INAPPROPRIATE_USERNAME_MESSAGE, 'Store validation errors remain friendly');
  console.log('PASS: 13+ username policy, evasions, ordinary names, format, rule-pattern parity and pre-write validation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
