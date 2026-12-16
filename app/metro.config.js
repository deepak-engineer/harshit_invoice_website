const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '..');
const sharedRoot = path.resolve(monorepoRoot, 'packages/shared');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [sharedRoot, path.resolve(monorepoRoot, 'node_modules')];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
  path.resolve(sharedRoot, 'node_modules'),
];
config.resolver.extraNodeModules = {
  '@crons/shared': sharedRoot,
};

module.exports = config;
