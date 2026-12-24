// Playwright config for the browser end-to-end suite.
// The runner in scripts/e2e.mjs builds the app, starts the local server and
// resets rate limits before it calls `playwright test`.
const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:8787'

export default {
  testDir: './test/e2e',
  testMatch: '*.spec.mjs',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['./test/e2e/reporter.mjs']],
  outputDir: 'test-results/e2e',
  use: {
    baseURL: BASE,
    headless: true,
    viewport: { width: 390, height: 844 },
    locale: 'en-US',
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
}
