export function clampAvatarFrame(image, size, frame) {
  'worklet';
  const zoom = Math.min(4, Math.max(1, frame.zoom));
  const scale = size / Math.min(image.width, image.height) * zoom;
  const limitX = Math.max(0, (image.width * scale - size) / 2);
  const limitY = Math.max(0, (image.height * scale - size) / 2);
  return {
    zoom,
    x: Math.min(limitX, Math.max(-limitX, frame.x)),
    y: Math.min(limitY, Math.max(-limitY, frame.y)),
  };
}

// Keep the image pixel underneath the pinch focal point in place while zooming.
// Focal coordinates are relative to the crop viewport, not the device screen.
export function pinchAvatarFrame(image, size, frame, ratio, previous, focal) {
  'worklet';
  const zoom = Math.min(4, Math.max(1, frame.zoom * ratio));
  const actualRatio = zoom / frame.zoom;
  return clampAvatarFrame(image, size, {
    zoom,
    x: focal.x - size / 2 - (previous.x - size / 2 - frame.x) * actualRatio,
    y: focal.y - size / 2 - (previous.y - size / 2 - frame.y) * actualRatio,
  });
}

// Use exactly the same image-to-viewport transform for preview and saved pixels.
export function getAvatarCrop(image, size, frame) {
  const safe = clampAvatarFrame(image, size, frame);
  const scale = size / Math.min(image.width, image.height) * safe.zoom;
  const side = Math.max(1, Math.min(image.width, image.height, Math.round(size / scale)));
  return {
    originX: Math.min(image.width - side, Math.max(0, Math.round((image.width - size / scale) / 2 - safe.x / scale))),
    originY: Math.min(image.height - side, Math.max(0, Math.round((image.height - size / scale) / 2 - safe.y / scale))),
    width: side,
    height: side,
  };
}
