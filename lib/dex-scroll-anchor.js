// Positions are relative to a stable row/header, never to the old document's
// total height. The intro is the only pixel anchor: expansion cannot resize it.
function captureDexAnchor(rows, list, preferredId) {
  if (!list) return { kind: 'intro', offset: 0 };
  const offset = list.getAbsoluteLastScrollOffset();
  const firstOffset = list.getFirstItemOffset();
  if (offset < firstOffset) return { kind: 'intro', offset: Math.max(0, offset) };
  const { startIndex, endIndex } = list.computeVisibleIndices();
  const visible = [];
  for (let index = Math.max(0, startIndex); index <= Math.min(rows.length - 1, endIndex); index++) visible.push(index);
  const preferred = rows.findIndex(row => row.id === preferredId);
  let index = visible.includes(preferred) ? preferred : visible.find(i => {
    const layout = list.getLayout(i);
    return layout && layout.y + firstOffset >= offset;
  });
  if (index == null) index = visible[0];
  const row = rows[index];
  const layout = row && list.getLayout(index);
  if (!layout) return { kind: 'intro', offset: 0 };
  return { kind: 'row', id: row.id, top: Math.max(0, layout.y + firstOffset - offset) };
}

function resolveDexAnchor(anchor, rows, list) {
  if (!anchor || !list) return null;
  if (anchor.kind === 'intro') return anchor.offset;
  const index = rows.findIndex(row => row.id === anchor.id);
  if (index < 0) return 0; // A filter removed the anchored breed.
  const layout = list.getLayout(index);
  if (!layout) return null; // Wait for the next real layout commit, not a timer.
  const last = list.getLayout(rows.length - 1);
  const firstOffset = list.getFirstItemOffset();
  const max = last ? Math.max(0, firstOffset + last.y + last.height - list.getWindowSize().height) : Infinity;
  return Math.max(0, Math.min(max, firstOffset + layout.y - anchor.top));
}

module.exports = { captureDexAnchor, resolveDexAnchor };
