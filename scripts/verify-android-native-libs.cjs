// Read-only inspection of a built APK's 64-bit ELF load-segment alignment.
// Pair with Android SDK zipalign -c -P 16 -v 4 and apksigner verify.
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const apk = process.argv[2];
if (!apk) throw Error('Usage: node scripts/verify-android-native-libs.cjs <apk>');
const filename = path.resolve(apk);
const entries = execFileSync('tar', ['-tf', filename], { encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
  .split(/\r?\n/).filter(name => /^lib\/(arm64-v8a|x86_64)\/[^/]+\.so$/.test(name));
assert(entries.length > 0, 'No 64-bit native libraries found');
const failures = [];
for (const entry of entries) {
  // Stream each exact archive entry; never extract arbitrary archive paths.
  const elf = execFileSync('tar', ['-xOf', filename, entry], { windowsHide: true, maxBuffer: 128 * 1024 * 1024 });
  assert.equal(elf.subarray(0, 4).toString('hex'), '7f454c46', entry);
  assert.equal(elf[4], 2, `${entry}: expected ELF64`);
  assert.equal(elf[5], 1, `${entry}: expected little endian`);
  const tableOffset = Number(elf.readBigUInt64LE(32));
  const entrySize = elf.readUInt16LE(54);
  const count = elf.readUInt16LE(56);
  assert(entrySize >= 56 && tableOffset + entrySize * count <= elf.length, `${entry}: invalid program headers`);
  let loadSegments = 0;
  for (let i = 0; i < count; i++) {
    const offset = tableOffset + i * entrySize;
    if (elf.readUInt32LE(offset) !== 1) continue; // PT_LOAD
    loadSegments++;
    const alignment = elf.readBigUInt64LE(offset + 48);
    const fileOffset = elf.readBigUInt64LE(offset + 8);
    const virtualAddress = elf.readBigUInt64LE(offset + 16);
    if (alignment < 16384n || (alignment & (alignment - 1n)) !== 0n || fileOffset % alignment !== virtualAddress % alignment) {
      failures.push({ entry, segment: i, alignment: alignment.toString() });
    }
  }
  assert(loadSegments > 0, `${entry}: no load segments`);
}
console.log(JSON.stringify({ librariesChecked: entries.length, abis: [...new Set(entries.map(e => e.split('/')[1]))], failures }, null, 2));
if (failures.length) process.exitCode = 1;
