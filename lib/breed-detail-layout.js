export function getBreedDetailLayout(width, height, insets) {
  const imageWidth = Math.max(1, Math.min(width - insets.left - insets.right, 760) - 34);
  const pageWidth = Math.max(1, imageWidth - 4);
  return { topInset: Math.max(insets.top + 8, height * 0.06), imageWidth, pageWidth, imageHeight: pageWidth };
}
