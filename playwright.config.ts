import { defineConfig, devices } from "@playwright/test"

// The production build on its own port: what users get, with no dev-server dependency
// optimiser reloading the page mid-test, and no clash with a `pnpm dev` on 3000.
const PORT = 3100
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`

/** What runs in Firefox and WebKit: the element itself, and the page that shows it off. */
const OTHER_ENGINES = /(lifecycle|landing|phone)\.spec\.ts/

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? (process.env.PLAYWRIGHT_WORKERS ?? "50%") : undefined,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/junit.xml" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 20_000
  },
  expect: { timeout: 7_500 },
  timeout: 60_000,
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 1000 } } },
    // The embed in the other engines: what every reader of a docs page gets. Asked for with BROWSERS=all, since each
    // needs its browser installed (`playwright install firefox webkit`). The playground's suite stays Chromium's.
    ...(process.env.BROWSERS === "all"
      ? [
          { name: "firefox", use: { ...devices["Desktop Firefox"] }, testMatch: OTHER_ENGINES },
          { name: "webkit", use: { ...devices["Desktop Safari"] }, testMatch: OTHER_ENGINES }
        ]
      : [])
  ],
  webServer: {
    command: `pnpm build && PORT=${PORT} node .output/server/index.mjs`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
})
