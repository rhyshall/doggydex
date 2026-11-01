const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const existingBlockList = config.resolver.blockList;
// Preview browser profiles contain short-lived directories. Keep all workspace
// scratch files out of Metro's crawler, watcher, and module resolution.
const tempPath = path.join(__dirname, 'temp')
  .split(path.sep)
  .map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('[\\\\/]');
config.resolver.blockList = [
  ...(Array.isArray(existingBlockList) ? existingBlockList : existingBlockList ? [existingBlockList] : []),
  new RegExp(`^${tempPath}(?:[\\\\/].*)?$`),
];

module.exports = config;
