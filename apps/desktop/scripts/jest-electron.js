#!/usr/bin/env node
/**
 * Run Jest inside Electron's bundled Node runtime.
 *
 * `postinstall` rebuilds native modules (better-sqlite3) against Electron's
 * ABI, so main-process tests fail under the system Node with a
 * NODE_MODULE_VERSION mismatch. Running Jest with ELECTRON_RUN_AS_NODE avoids
 * having to rebuild back and forth during local development.
 * (CI rebuilds better-sqlite3 for Node and uses plain `npm test`.)
 *
 * Usage: npm run test:electron -w @ledgr/desktop [-- <jest args>]
 */
const { spawnSync } = require('child_process');
const path = require('path');
const electronPath = require('electron');

// jest's package "exports" hides bin/jest.js, so resolve it from package.json
const jestBin = path.join(path.dirname(require.resolve('jest/package.json')), 'bin', 'jest.js');

const result = spawnSync(
  electronPath,
  [jestBin, ...process.argv.slice(2)],
  { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }
);

process.exit(result.status ?? 1);
