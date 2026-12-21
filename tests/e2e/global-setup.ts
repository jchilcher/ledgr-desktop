import { FullConfig } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

/**
 * Give each test run its own empty userData directory. The tests must never
 * touch the real Ledgr data folder. The returned function is the teardown.
 */
async function globalSetup(_config: FullConfig) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgr-e2e-'));
  // Workers inherit this; see launch.ts
  process.env.LEDGR_E2E_USER_DATA = userDataDir;

  return async () => {
    fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
}

export default globalSetup;
