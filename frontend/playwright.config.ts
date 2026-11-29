import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the REAL stack (no mocks): start the AI service and gateway first,
 * then `npm run e2e`. Uses the locally installed Chrome (channel 'chrome') so no browser
 * download is needed; set E2E_CHANNEL=msedge or install Playwright's Chromium in CI.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  expect: { timeout: 120_000 },
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.E2E_CHANNEL ?? 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npx vite --port 5173',
        url: 'http://localhost:5173',
        reuseExistingServer: true,
        timeout: 300_000,
      },
});
