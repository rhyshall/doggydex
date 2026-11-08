// Window coordinates. Leave enough clearance for the small upward float.
function coatNotificationPosition({ anchor, obstacles, width, height, viewport, insets, floatDistance = 8 }) {
  const left = Math.max(insets.left + 12, Math.min(anchor.x + anchor.width / 2 - width / 2, viewport.width - insets.right - width - 12));
  const top = anchor.y - height - 8;
  const bounds = { left, right: left + width, top: top - floatDistance, bottom: top + height };
  if (bounds.top < insets.top + 8 || bounds.bottom > viewport.height - insets.bottom - 8) return null;
  if (obstacles.some(rect => bounds.left < rect.x + rect.width && bounds.right > rect.x && bounds.top < rect.y + rect.height && bounds.bottom > rect.y)) return null;
  return { left, top };
}
module.exports = { coatNotificationPosition };
