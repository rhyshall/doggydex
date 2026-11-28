const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

const math = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/avatar-crop.js', 'utf8').replace(/export /g, ''), math);
const center = { zoom: 1, x: 0, y: 0 };
assert.equal(JSON.stringify(math.getAvatarCrop({ width: 1200, height: 800 }, 320, center)), JSON.stringify({ originX: 200, originY: 0, width: 800, height: 800 }));
assert.equal(JSON.stringify(math.getAvatarCrop({ width: 800, height: 1200 }, 320, center)), JSON.stringify({ originX: 0, originY: 200, width: 800, height: 800 }));
for (const image of [{ width: 4032, height: 3024 }, { width: 3024, height: 4032 }, { width: 511, height: 511 }]) {
  for (const size of [180, 280, 350, 480]) for (const zoom of [0.5, 1, 1.75, 4, 8]) for (const offset of [-10000, -30, 0, 47, 10000]) {
    const safe = math.clampAvatarFrame(image, size, { zoom, x: offset, y: offset });
    const crop = math.getAvatarCrop(image, size, safe);
    assert.equal(crop.width, crop.height);
    assert.ok(crop.originX >= 0 && crop.originY >= 0);
    assert.ok(crop.originX + crop.width <= image.width);
    assert.ok(crop.originY + crop.height <= image.height);
    const scale = size / Math.min(image.width, image.height) * safe.zoom;
    const previewX = (image.width - size / scale) / 2 - safe.x / scale;
    const previewY = (image.height - size / scale) / 2 - safe.y / scale;
    assert.ok(Math.abs(previewX - crop.originX) <= 1);
    assert.ok(Math.abs(previewY - crop.originY) <= 1);
  }
}

function extract(file, names) {
  const source = fs.readFileSync(file, 'utf8'), result = {};
  babel.transformSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
    FunctionDeclaration(path) { if (names.includes(path.node.id.name)) result[path.node.id.name] = source.slice(path.node.start, path.node.end); },
  } })] });
  return result;
}

(async () => {
  const { choosePhoto } = extract('app/account.jsx', ['choosePhoto']);
  const pickerFlow = choosePhoto
    .replace("import('expo-image-picker')", 'loadPicker()')
    .replace("import('expo-image-manipulator')", 'loadManipulator()');
  for (const scenario of ['old-cancel', 'old-save', 'new-cancel', 'new-edit', 'new-ios-edit', 'new-ios-cancel', 'web', 'missing-picker']) {
    let imports = 0, saves = 0, editors = 0, alerts = 0, pickerImports = 0;
    const modern = scenario.startsWith('new') || scenario === 'web';
    const canceled = scenario.endsWith('cancel');
    const asset = { uri: 'file:photo', width: 800, height: 600, base64: 'photo' };
    const flow = vm.createContext({
      Platform: { OS: scenario === 'web' ? 'web' : scenario.includes('ios') ? 'ios' : 'android' }, user: { uid: 'player' },
      requireOptionalNativeModule: name => name === 'ExponentImagePicker' ? scenario !== 'missing-picker' : modern,
      setPhotoNotice() {}, Alert: { alert() { alerts++; } }, console,
      loadPicker: async () => { pickerImports++; return {
        requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
        launchImageLibraryAsync: async options => {
          assert.equal(options.allowsEditing, !modern);
          if (!modern) assert.equal(options.base64, true);
          return canceled ? { canceled: true, assets: null } : { canceled: false, assets: [asset] };
        },
      }; },
      loadManipulator: async () => { imports++; assert.ok(modern, 'Never evaluate unavailable native module'); return {}; },
      saveCroppedPhoto: async () => { saves++; return true; },
      setPhotoEditor() { editors++; },
    });
    vm.runInContext(pickerFlow, flow);
    await flow.choosePhoto();
    assert.equal(imports, modern ? 1 : 0);
    assert.equal(saves, scenario === 'old-save' ? 1 : 0);
    assert.equal(editors, scenario === 'new-edit' || scenario === 'new-ios-edit' || scenario === 'web' ? 1 : 0);
    assert.equal(alerts, scenario === 'missing-picker' ? 1 : 0);
    if (scenario === 'missing-picker') assert.equal(pickerImports, 0);
  }
  const { usePhoto } = extract('components/profile-photo-cropper.jsx', ['usePhoto']);
  let saves = 0, crops = 0, releases = 0, finishSave;
  const context = vm.createContext({
    working: { current: false }, loaded: true, size: 320, image: { width: 1200, height: 800, uri: 'file:photo' },
    cropFrame: { value: center }, getAvatarCrop: math.getAvatarCrop,
    setBusy() {}, setError(value) { context.error = value; },
    manipulator: { SaveFormat: { JPEG: 'jpeg' }, ImageManipulator: { manipulate: () => ({
      crop(rect) { assert.equal(rect.width, 800); crops++; }, resize(size) { assert.equal(size.width, 512); },
      renderAsync: async () => ({ saveAsync: async options => { assert.equal(options.base64, true); return { base64: 'image', uri: 'file:crop' }; }, release() { releases++; } }),
      release() { releases++; },
    }) } },
    onSave: async result => { saves++; assert.equal(result.mimeType, 'image/jpeg'); return new Promise(resolve => { finishSave = resolve; }); },
  });
  vm.runInContext(usePhoto, context);
  const first = context.usePhoto();
  await context.usePhoto();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saves, 1, 'Rapid taps save only once');
  assert.equal(crops, 1);
  finishSave(true);
  await first;
  assert.equal(releases, 2);
  assert.equal(context.working.current, false);
  context.onSave = async () => false;
  await context.usePhoto();
  assert.match(context.error, /Couldn’t save/);
  assert.equal(context.working.current, false, 'Failed saves can be retried');

  const { saveCroppedPhoto } = extract('app/account.jsx', ['saveCroppedPhoto']);
  let avatar, closed = false, fail = false;
  const account = vm.createContext({
    user: { uid: 'player' }, auth: { currentUser: { uid: 'player' } }, db: {},
    MAX_PROFILE_PHOTO_BASE64_LENGTH: 700000, setUploadingPhoto() {},
    doc: () => ({}), googlePhotoURL: () => null, serverTimestamp: () => 1,
    setDoc: async (_, data) => { if (fail) throw Error('offline'); assert.equal(data.profilePhotoBase64, 'cropped'); },
    setPhotoURL: value => { avatar = value; }, setHasCustomPhoto() {}, setPhotoNotice() {},
    setPhotoEditor: value => { closed = value === null; }, logPhotoStorageError() {},
  });
  vm.runInContext(saveCroppedPhoto, account);
  const asset = { uri: 'file:crop', base64: 'cropped', mimeType: 'image/jpeg' };
  assert.equal(await account.saveCroppedPhoto(asset), true);
  assert.equal(avatar, 'data:image/jpeg;base64,cropped');
  assert.ok(closed, 'Successful save updates avatar and dismisses editor');
  fail = true; closed = false; avatar = 'existing';
  assert.equal(await account.saveCroppedPhoto(asset), false);
  assert.equal(avatar, 'existing');
  assert.equal(closed, false, 'Keep editor open on save failure');
  console.log('Avatar crop bounds, preview alignment, duplicate taps, retry and profile-save checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
