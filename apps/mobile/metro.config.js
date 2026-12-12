const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch workspace root so Metro can resolve all monorepo packages & hoisted dependencies
config.watchFolders = [workspaceRoot];

// 2. Resolve packages from both local apps/mobile and root monorepo node_modules
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// 3. Prevent Metro from scanning or watching backend, git, and documentation folders
config.resolver.blockList = [
  new RegExp(`^${path.resolve(workspaceRoot, 'apps/backend')}/.*`),
  new RegExp(`^${path.resolve(workspaceRoot, '.git')}/.*`),
  new RegExp(`^${path.resolve(workspaceRoot, 'docker')}/.*`),
  new RegExp(`^${path.resolve(workspaceRoot, 'docs')}/.*`),
  new RegExp(`^${path.resolve(projectRoot, '.expo')}/.*`),
];

module.exports = config;
