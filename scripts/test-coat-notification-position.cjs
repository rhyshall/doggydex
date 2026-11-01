const assert = require('node:assert/strict');
const { coatNotificationPosition } = require('../lib/coat-notification-position');
for (const screenWidth of [320, 390, 768]) {
  const input = { anchor: { x: screenWidth - 140, y: 300, width: 120, height: 140 }, obstacles: [], width: 260, height: 75, viewport: { width: screenWidth, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } };
  const position = coatNotificationPosition(input);
  assert(position.left >= 12 && position.left + 260 <= screenWidth - 12);
  assert(position.top + 75 < input.anchor.y, 'Reward sits above the selected image');
  assert.equal(coatNotificationPosition({ ...input, obstacles: [{ x: 0, y: 190, width: screenWidth, height: 90 }] }), null, 'Use header when a prompt, HUD or another answer occupies the space');
  assert.equal(coatNotificationPosition({ ...input, anchor: { ...input.anchor, y: 90 } }), null, 'Respect top safe area and float clearance');
}
console.log('PASS: selected-answer placement, narrow screens, safe-area bounds and occupied-space fallback.');
