const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const math = fs.readFileSync('lib/avatar-crop.js', 'utf8').replace(/export /g, '');
const source = fs.readFileSync('hooks/use-avatar-gestures.js', 'utf8');
function harness() {
  let cursor = 0, image = { width: 800, height: 800, uri: 'photo' }, size = 320, enabled = true;
  const slots = [], effects = [], activity = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const memo = (fn, deps) => {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) slots[index] = { deps, value: fn() };
    return slots[index].value;
  };
  const gesture = () => {
    const result = { handlers: {}, config: {} };
    for (const key of ['onStart', 'onUpdate', 'onFinalize']) result[key] = fn => { result.handlers[key] = fn; return result; };
    for (const key of ['enabled', 'minDistance', 'averageTouches']) result[key] = value => { result.config[key] = value; return result; };
    return result;
  };
  const ctx = vm.createContext({
    Gesture: { Pan: gesture, Pinch: gesture, Simultaneous: (pan, pinch) => ({ pan, pinch }) },
    runOnJS: fn => fn, useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
    useSharedValue: initial => { const index = cursor++; return slots[index] || (slots[index] = { value: initial }); },
    useState: initial => {
      const index = cursor++;
      if (!slots[index]) { slots[index] = { value: initial }; slots[index].set = value => { slots[index].value = value; }; }
      return [slots[index].value, slots[index].set];
    },
    useLayoutEffect: (fn, deps) => { const index = cursor++; if (!same(slots[index]?.deps, deps)) { slots[index] = { deps }; effects.push(fn); } },
    useAnimatedStyle: fn => ({ read: fn }),
    useAnimatedReaction: (prepare, react) => { ctx.reaction = { prepare, react }; },
  });
  vm.runInContext(math + '\n' + source.replace(/^import .*;\r?\n/gm, '').replace('export function', 'function'), ctx);
  const onActive = value => activity.push(value);
  let hook;
  const render = () => { cursor = 0; hook = ctx.useAvatarGestures(image, size, enabled, onActive); while (effects.length) effects.shift()(); return hook; };
  render();
  const update = () => { ctx.reaction.react(ctx.reaction.prepare(), null); return render(); };
  return { render, update, activity, get current() { return hook; }, setImage: next => { image = next; return render(); }, disable: () => { enabled = false; return render(); } };
}
const close = (actual, expected) => assert(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
for (const platform of ['android', 'ios']) {
  const h = harness();
  const { pan, pinch } = h.current.gesture;
  assert(pan.config.averageTouches, 'Android uses the same centroid convention as iOS');
  const focal = (scale, count = 2, x = 200, y = 160) => ({ scale, numberOfPointers: count, focalX: x, focalY: y });
  pinch.handlers.onStart(focal(1));
  pinch.handlers.onUpdate(focal(2));
  close(h.current.frame.value.zoom, 2);
  close(h.current.frame.value.x, -40); // The off-centre image pixel stays under the pinch.
  h.update(); assert.equal(h.current.zoom, 2);
  assert.equal(h.current.gesture.pinch, pinch, 'Percentage rerenders preserve recognizer identity');
  pinch.handlers.onUpdate(focal(10)); close(h.current.frame.value.zoom, 4);
  pinch.handlers.onUpdate(focal(9)); close(h.current.frame.value.zoom, 3.6); // Immediate reversal at max.
  pinch.handlers.onUpdate(focal(0.1)); close(h.current.frame.value.zoom, 1);
  close(h.current.frame.value.x, 0);
  pinch.handlers.onFinalize();
  h.current.changeZoom(0.25); close(h.current.frame.value.zoom, 1.25);
  pinch.handlers.onStart(focal(1)); pinch.handlers.onUpdate(focal(2));
  close(h.current.frame.value.zoom, 2.5, `${platform} pinch starts from button zoom`);
  pinch.handlers.onFinalize();
  h.current.changeZoom(-0.25); h.update(); close(h.current.zoom, 2.25);
  const move = (x, count = 1) => ({ translationX: x, translationY: 0, numberOfPointers: count });
  pan.handlers.onStart(move(0));
  const before = h.current.frame.value.x;
  pan.handlers.onUpdate(move(20)); close(h.current.frame.value.x, before + 20);
  pinch.handlers.onStart(focal(1));
  const beforePinch = h.current.frame.value.x;
  pan.handlers.onUpdate(move(platform === 'android' ? 90 : 20, 2));
  close(h.current.frame.value.x, beforePinch, 'Pan does not compete with pinch translation');
  pinch.handlers.onUpdate(focal(1, 2, 210)); close(h.current.frame.value.x, beforePinch + 10);
  const beforeThirdFinger = h.current.frame.value.x;
  pinch.handlers.onUpdate(focal(1.5, 3, 290)); close(h.current.frame.value.x, beforeThirdFinger);
  pinch.handlers.onFinalize();
  pan.handlers.onUpdate(move(130)); close(h.current.frame.value.x, beforeThirdFinger, 'Finger lift rebases without a jump');
  pan.handlers.onUpdate(move(140)); close(h.current.frame.value.x, beforeThirdFinger + 10);
  pan.handlers.onUpdate(move(10000)); close(h.current.frame.value.x, 200, 'Image stays over crop edge');
  pan.handlers.onFinalize(); assert.equal(h.activity.at(-1), false);
  const transforms = h.current.imageStyle.read();
  assert.deepEqual(Object.keys(transforms), ['transform'], 'Gesture motion never resizes image layout');
  h.current.updateFrame({ zoom: 1, x: 0, y: 0 }); h.update(); assert.equal(h.current.zoom, 1);
  h.current.changeZoom(2);
  h.setImage({ width: 1200, height: 800, uri: 'rotated' }); h.update(); assert.equal(h.current.zoom, 1, 'Rotation resets framing');
  const disabled = h.disable(); assert.equal(disabled.gesture.pinch.config.enabled, false); assert.equal(disabled.gesture.pan.config.enabled, false);
}
// Verify the actual native callback chains compile as worklets with the installed plugin.
const compiled = babel.transformSync(source, { filename: 'hooks/use-avatar-gestures.js', configFile: false, babelrc: false, plugins: ['react-native-worklets/plugin'] }).code;
assert(compiled.includes('__workletHash'), 'Gesture callbacks must run on the UI thread');
const component = fs.readFileSync('components/profile-photo-cropper.jsx', 'utf8');
assert(component.indexOf('<GestureHandlerRootView') > component.indexOf('<Modal'), 'Android modal owns a gesture root');
assert(component.includes('touchAction="none"'), 'Web touch input is not stolen by browser page zoom');
assert(component.includes('getAvatarCrop(image, size, cropFrame.value)'), 'Saving reads the latest native frame');
assert(!component.includes('PanResponder'));
console.log('PASS: native worklet compilation, Android/iOS pointer sequences, focal zoom, 1x–4x bounds, buttons, drag/pinch handoff, stable recognizers, rotation and modal wiring.');
