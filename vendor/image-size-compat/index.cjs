const fs = require('node:fs');
const upstream = require('image-size-parser');
const { imageSizeFromFile, setConcurrency } = require('image-size-parser/fromFile');

// Metro 0.83 calls image-size synchronously with both filenames and buffers.
// Keep that interface, but delegate every format parser to the patched release.
// Match the old library's bounded file-header read rather than loading full files.
const MAX_HEADER_BYTES = 512 * 1024;
let disabledFS = false;

function imageSize(input, callback) {
  if (input instanceof Uint8Array) return upstream.imageSize(input);
  if (typeof input !== 'string' || disabledFS) {
    throw new TypeError('invalid invocation. input should be a Uint8Array');
  }
  if (typeof callback === 'function') {
    imageSizeFromFile(input).then(result => callback(null, result), callback);
    return;
  }

  const descriptor = fs.openSync(input, 'r');
  let header;
  try {
    const size = fs.fstatSync(descriptor).size;
    if (size <= 0) throw new Error('Empty file');
    header = Buffer.alloc(Math.min(size, MAX_HEADER_BYTES));
    let offset = 0;
    while (offset < header.length) {
      const count = fs.readSync(descriptor, header, offset, header.length - offset, offset);
      if (count === 0) break;
      offset += count;
    }
    header = header.subarray(0, offset);
  } finally {
    fs.closeSync(descriptor);
  }
  return upstream.imageSize(header);
}

// Preserve the named/default and optional file APIs exposed by image-size 1.x.
module.exports = imageSize;
Object.assign(imageSize, {
  default: imageSize,
  imageSize,
  disableFS: value => { disabledFS = value; },
  disableTypes: upstream.disableTypes,
  setConcurrency,
  types: upstream.types,
});
