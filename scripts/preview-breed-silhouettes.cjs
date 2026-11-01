const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { code } = babel.transformSync(fs.readFileSync('components/breed-silhouette.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
});
const context = vm.createContext({ React, memo: fn => fn, Svg: ({ children, ...props }) => React.createElement('svg', { width: props.width, height: props.height, viewBox: props.viewBox }, children), Path: 'path', Circle: 'circle' });
const component = vm.runInContext(`${code}\nBreedSilhouette`, context);
const breeds = require('../data/dog-breeds.json').breeds.map(breed => breed.breed || breed.breed_name);
const cards = breeds.map(name => `<div>${renderToStaticMarkup(React.createElement(component, { name }))}<p>${name}</p></div>`).join('');
fs.mkdirSync('temp', { recursive: true });
fs.writeFileSync('temp/silhouette-review.html', `<html><head><meta charset="utf-8"><style>body{background:#fff6e8;display:grid;grid-template-columns:repeat(8,1fr);gap:8px;font:12px Arial;color:#44392f}body>div{text-align:center;height:85px;padding:8px;background:#fffdf7}p{margin:6px 0}</style></head><body>${cards}</body></html>`);
console.log(`Rendered ${breeds.length} breed silhouettes at their actual thumbnail size.`);
