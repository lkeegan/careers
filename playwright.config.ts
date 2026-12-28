import { defineConfig } from '@playwright/test';

// These need the built page in dist/. `pnpm run test:browser` builds it first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? '75%' : '50%', // each needs up to 1 GB of memory
  timeout: 40_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: { serviceWorkers: 'block', trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome', viewport: { width: 1180, height: 820 } } },
    { name: 'safari', use: { browserName: 'webkit', viewport: { width: 1180, height: 820 } } },
    { name: 'phone', use: { browserName: 'webkit', viewport: { width: 390, height: 700 } } },
  ],
});
