/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const parser = require('@babel/parser');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'hosting/email-action');
const source = fs.readFileSync(path.join(root, 'constants/theme.ts'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['typescript'] });
const declaration = ast.program.body.find((node) => node.type === 'ExportNamedDeclaration'
  && node.declaration?.declarations?.[0]?.id.name === 'DoggyDexTheme').declaration.declarations[0];
const initializer = declaration.init.expression || declaration.init;
const theme = vm.runInNewContext(`(${source.slice(initializer.start, initializer.end)})`);
const variables = {
  primary: theme.colors.primary, gold: theme.colors.gold, card: theme.colors.card,
  surface: theme.colors.surface, text: theme.colors.text, 'text-secondary': theme.colors.textSecondary,
  border: theme.colors.border, 'radius-large': `${theme.radii.large}px`, 'radius-medium': `${theme.radii.medium}px`,
};
fs.mkdirSync(path.join(output, 'assets'), { recursive: true });
fs.copyFileSync(path.join(root, 'img/doggydex.png'), path.join(output, 'assets/doggydex.png'));
fs.copyFileSync(path.join(root, 'assets/images/paw-favicon.png'), path.join(output, 'assets/paw-favicon.png'));
fs.writeFileSync(path.join(output, 'theme.css'), `/* Generated from constants/theme.ts; run node scripts/build-email-action.cjs. */\n:root {\n${Object.entries(variables).map(([key, value]) => `  --${key}: ${value};`).join('\n')}\n}\n`);
console.log('Email action page assets and theme synchronized with DoggyDex.');
