import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const launchOptions: {
  executablePath?: string;
  args: string[];
} = {
  args: [
    '--no-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
};
if (existsSync(chromePath)) launchOptions.executablePath = chromePath;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4175',
    headless: true,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions,
  },
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : {
        command: 'bun scripts/serve-dist.mjs dist 4175',
        url: 'http://127.0.0.1:4175',
        reuseExistingServer: true,
        timeout: 30_000,
      },
});

