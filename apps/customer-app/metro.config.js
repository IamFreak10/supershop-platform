const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Resolve @babel/runtime (injected by Babel/Metro transforms) inside pnpm's isolated layout.
const expoDir = path.dirname(require.resolve('expo/package.json', { paths: [__dirname] }));
const babelRuntimeDir = path.dirname(
  require.resolve('@babel/runtime/package.json', { paths: [expoDir, __dirname] }),
);

config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  '@babel/runtime': babelRuntimeDir,
};

module.exports = config;
