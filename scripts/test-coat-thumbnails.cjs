const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { imageSize } = require('image-size');
const source = fs.readFileSync('lib/coat-thumbnails.js', 'utf8');
const context = vm.createContext({ require: path => path.replace('../', '') });
vm.runInContext(source.replace('export function', 'function'), context);
let originals = 0, thumbnails = 0, count = 0;
for (const coat of require('../data/dog-breeds.json').breeds.flatMap(b => b.coats)) {
  if (!fs.existsSync('img/' + coat.img_filename)) continue;
  const path = context.getCoatThumbnail(coat.img_filename);
  assert(path, `Missing thumbnail: ${coat.img_filename}`);
  const bytes = fs.readFileSync(path), size = imageSize(bytes);
  assert(size.width > 0 && size.height > 0 && Math.max(size.width, size.height) <= 320);
  const originalSize = imageSize(fs.readFileSync('img/' + coat.img_filename));
  assert(Math.abs(size.width / size.height - originalSize.width / originalSize.height) < .02, 'Preserve framing/aspect ratio');
  thumbnails += bytes.length; originals += fs.statSync('img/' + coat.img_filename).size; count++;
}
assert.equal(context.getCoatThumbnail('remote-new-coat.jpg'), null, 'New remote coats retain the normal image fallback');
assert(thumbnails < originals * .5, 'Grid assets must be meaningfully smaller');
assert.equal(count, 597);
console.log(`PASS: ${count} cached thumbnail assets, longest edge <=320px, ${Math.round((1 - thumbnails / originals) * 100)}% smaller; originals remain available for details.`);
