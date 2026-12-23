// Metro config for the KH-TECH monorepo.
// The shared content model lives in ../../packages/shared and is imported
// as '@kh-tech/shared' (mirrored by tsconfig paths for the type checker).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch the whole monorepo so edits in packages/shared trigger reloads.
config.watchFolders = [monorepoRoot];

// Resolve node_modules from the app first, then the monorepo root.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Map the shared package to its TypeScript source (no build step needed).
config.resolver.extraNodeModules = {
  '@kh-tech/shared': path.resolve(monorepoRoot, 'packages/shared/src'),
};

module.exports = config;
