const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const rn = require('react-native-web');
const phonetics = require('../data/breed-phonetics.json');
const context = vm.createContext({ React, ...rn, phonetics, ThemedText: rn.Text,
  BreedPronunciationButton: () => React.createElement(rn.View, { 'data-testid': 'speaker', style: { width: 44, height: 44, flexShrink: 0 } }),
});
for (const file of ['components/breed-phonetic.jsx', 'components/breed-pronunciation-heading.jsx']) {
const { code } = require('@babel/core').transformSync(fs.readFileSync(file, 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
vm.runInContext(code, context);
}
const markup = [320, 375, 430].map(width => `<section style="width:${width}px">` + Object.keys(phonetics).map(breedId =>
  [false, true].map(showPhonetics => `<article style="width:100%;padding:16px 72px 16px 16px;box-sizing:border-box">${renderToStaticMarkup(React.createElement(context.BreedPronunciationHeading, {
    breedId, name: breedId.replaceAll('_', ' '), showPhonetics, active: true,
    centered: showPhonetics, textStyle: { fontSize: 27, lineHeight: 32 },
  }))}</article>`).join('')).join('') + '</section>').join('');
const html = `<!doctype html><style>${rn.StyleSheet.getSheet().textContent}</style>${markup}<script>
const labels = [...document.querySelectorAll('[aria-label^="Pronunciation:"]')];
const failures = labels.filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || el.getBoundingClientRect().right > el.parentElement.getBoundingClientRect().right + 1);
for (const speaker of document.querySelectorAll('[data-testid="speaker"]')) {
  const row = speaker.parentElement;
  const text = speaker.previousElementSibling;
  const s = speaker.getBoundingClientRect(), t = text.getBoundingClientRect(), r = row.getBoundingClientRect();
  if (s.left < t.right - 1 || s.right > r.right + 1 || Math.abs((s.top + s.height / 2) - (t.top + t.height / 2)) > 1) failures.push(speaker);
}
document.body.dataset.result = failures.length ? 'FAIL' : 'PASS';
document.body.dataset.checked = labels.length;
</script>`;
const target = path.resolve('temp/phonetic-layout.html');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, html);
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const result = spawnSync(chrome, ['--headless', '--disable-gpu', '--no-first-run', '--dump-dom', '--user-data-dir=' + path.resolve('temp/phonetic-browser'), 'file:///' + target.replaceAll('\\', '/')], { encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
if (result.error) throw result.error;
assert.equal(result.status, 0, result.stderr);
assert(result.stdout.includes('data-result="PASS"'), 'Rendered phonetics must not overflow');
assert(result.stdout.includes('data-checked="456"'));
console.log('Chrome layout passed: 152 breeds, phonetics ON/OFF at 320, 375 and 430px; no overlap/overflow and speakers vertically centered.');
