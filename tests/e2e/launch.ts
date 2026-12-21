import { _electron as electron, ElectronApplication } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const appDir = path.resolve(__dirname, '../../apps/desktop');

/** Launch the built app against this run's temporary userData directory. */
export async function launchApp(): Promise<ElectronApplication> {
  const userDataDir = process.env.LEDGR_E2E_USER_DATA;
  if (!userDataDir) {
    throw new Error('LEDGR_E2E_USER_DATA is not set; run tests through playwright.config.ts');
  }

  const electronApp = await electron.launch({
    args: [appDir, `--user-data-dir=${userDataDir}`],
  });

  const actual = await electronApp.evaluate(({ app }) => app.getPath('userData'));
  if (fs.realpathSync(actual) !== fs.realpathSync(userDataDir)) {
    await electronApp.close();
    throw new Error(`Refusing to test against ${actual}; expected ${userDataDir}`);
  }

  return electronApp;
}
