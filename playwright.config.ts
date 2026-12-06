import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:4317', trace: 'retain-on-failure' },
  webServer: {
    command: 'node scripts/preview.mjs',
    url: 'http://127.0.0.1:4317',
    reuseExistingServer: true,
    timeout: 20000
  },
  reporter: 'list'
});
