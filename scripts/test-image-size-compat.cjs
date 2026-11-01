const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { spawnSync } = require('node:child_process');
const size = require('image-size');

if (process.argv[2] === '--malformed') {
  // Isolate malicious inputs: a regressed parser must fail the test, not hang it.
  assert.throws(() => size(fs.readFileSync(process.argv[3])));
  assert.throws(() => size(process.argv[3]));
  process.exit(0);
}

function box(type, payload = Buffer.alloc(0)) {
  const result = Buffer.alloc(8 + payload.length);
  result.writeUInt32BE(result.length, 0);
  result.write(type, 4, 'ascii');
  payload.copy(result, 8);
  return result;
}

async function main() {
  const metroRequire = createRequire(require.resolve('metro/package.json'));
  assert.equal(metroRequire.resolve('image-size'), require.resolve('image-size'));
  assert.equal(size.default, size);
  assert.equal(size.imageSize, size);
  const metro = require('metro/private/Assets');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'doggydex-image-size-'));
  try {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF9sAAAAASUVORK5CYII=', 'base64');
    const filename = path.join(directory, 'pixel.png');
    fs.writeFileSync(filename, png);
    assert.deepEqual(size(png), { width: 1, height: 1, type: 'png' });
    assert.deepEqual(size(new Uint8Array(png)), size(png));
    assert.deepEqual(size(filename), size(png));
    assert.deepEqual(metro.getAssetSize('png', png, filename), { width: 1, height: 1 });
    const asset = await metro.getAssetData(filename, 'pixel.png', [], 'android', '/assets');
    assert.equal(asset.width, 1);
    assert.equal(asset.height, 1);
    size.setConcurrency(2);
    assert.deepEqual(await new Promise((resolve, reject) => size(filename, (error, result) => error ? reject(error) : resolve(result))), size(png));
    await assert.rejects(new Promise((resolve, reject) => size(path.join(directory, 'missing.png'), (error, result) => error ? reject(error) : resolve(result))), { code: 'ENOENT' });
    size.setConcurrency(100);
    size.disableFS(true);
    assert.throws(() => size(filename), TypeError);
    assert.equal(size(png).width, 1, 'Disabling file access must preserve buffer parsing');
    size.disableFS(false);
    size.disableTypes(['png']);
    assert.throws(() => size(png), /disabled file type/);
    size.disableTypes([]);
    fs.writeFileSync(path.join(directory, 'empty.png'), '');
    assert.throws(() => size(path.join(directory, 'empty.png')), /Empty file/);

    // Zero-length entries/boxes previously prevented parser offsets advancing.
    const icns = Buffer.alloc(16);
    icns.write('icns'); icns.writeUInt32BE(16, 4); icns.write('ic07', 8);
    const jxl = Buffer.concat([box('JXL ', Buffer.from([13, 10, 135, 10])), box('ftyp', Buffer.from('jxl \0\0\0\0')), Buffer.from('000000006a786c70', 'hex')]);
    const ispe = box('ispe', Buffer.alloc(12));
    ispe.writeUInt32BE(0, 0);
    const heif = Buffer.concat([box('ftyp', Buffer.from('heic\0\0\0\0')), box('meta', Buffer.concat([Buffer.alloc(4), box('iprp', box('ipco', ispe))]))]);
    for (const [name, bytes] of Object.entries({ icns, jxl, heif })) {
      const file = path.join(directory, `malformed.${name}`);
      fs.writeFileSync(file, bytes);
      const child = spawnSync(process.execPath, [__filename, '--malformed', file], { timeout: 3000, encoding: 'utf8', windowsHide: true });
      assert.ifError(child.error);
      assert.equal(child.status, 0, `${name}: ${child.stderr}`);
    }
  } finally {
    size.disableFS(false);
    size.disableTypes([]);
    for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
    fs.rmdirSync(directory);
  }

  // Exercise every bundled breed image through both legacy call signatures.
  const imageDirectory = path.resolve(__dirname, '../img');
  const files = fs.readdirSync(imageDirectory).filter(file => /\.(png|jpe?g|gif|webp)$/i.test(file));
  assert(files.length > 0);
  for (const file of files) {
    const filename = path.join(imageDirectory, file);
    const result = size(filename);
    assert(result.width > 0 && result.height > 0, file);
    assert.deepEqual(result, size(fs.readFileSync(filename)), file);
  }
  console.log(`PASS: Metro buffer/file APIs, callback/errors, disabled types, ${files.length} breed images and bounded rejection of malformed ICNS/JXL/HEIF.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
