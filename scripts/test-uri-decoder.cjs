const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const query = require('query-string');
const queryRequire = require('node:module').createRequire(require.resolve('query-string'));
const decode = queryRequire('decode-uri-component');
const source = fs.readFileSync('vendor/decode-uri-component/index.js', 'utf8')
  // Git may check out CRLF on Windows; compare source independently of EOLs.
  .replace(/\r\n/g, '\n')
  .replace('module.exports = function decodeUriComponent(encodedURI)', 'export default function decodeUriComponent(encodedURI)');
assert.equal(crypto.createHash('sha256').update(source).digest('hex'), '6a86ac891edf15c5efa0841ebb31935e3669d58b98318b57d7b08a4530317cb0', 'Only the module export differs from upstream');
assert.equal(queryRequire.resolve('decode-uri-component'), require.resolve('../vendor/decode-uri-component'));
for (const value of ['Black & Tan', '犬', '🐕', 'a+b=c', 'https://example.com/a?b=c#d']) {
  assert.equal(decode(encodeURIComponent(value)), value);
  assert.equal(query.parse(query.stringify({ value })).value, value);
}
const callback = query.parse('code=abc%2B123%3D&state=state%2Fvalue&scope=openid+email');
assert.equal(callback.code, 'abc+123=');
assert.equal(callback.state, 'state/value');
assert.equal(callback.scope, 'openid email');
assert.deepEqual(Array.from(query.parse('coat=white&coat=black').coat), ['white', 'black']);
assert.equal(decode('%E0%A4%A'), '%E0%A4%A');
assert.throws(() => decode(null), TypeError);
const start = performance.now();
for (const value of ['%FF'.repeat(20000), ('%41'.repeat(100) + '%FF').repeat(200), '%E0%A4%A'.repeat(10000)]) {
  assert.equal(typeof query.parse('value=' + value).value, 'string');
}
assert(performance.now() - start < 3000, 'Malformed URI decoding must finish without exponential/quadratic retry');
console.log('PASS: upstream parity, CommonJS routing integration, Unicode/OAuth query semantics and bounded malformed-input decoding.');
