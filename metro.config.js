// Learn more: https://docs.expo.dev/guides/customizing-metro/
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The Firebase Functions backend (server/) and tools/ are not part of the app
// bundle. server/ has its own node_modules (~9k files) and secrets, which make
// Metro's file watcher time out ("Failed to start watch mode") — keep them out.
const escape = (p) => p.replace(/[/\\]/g, '[/\\\\]').replace(/\./g, '\\.');
const excluded = ['server', 'tools'].map(
  (dir) => new RegExp(`^${escape(path.resolve(__dirname, dir))}[/\\\\].*`)
);

const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  ...excluded,
];

module.exports = config;
