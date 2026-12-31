import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./__tests__/browser",
  outputDir: ".tmp/browser-results",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3127",
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    // The site refuses clients that say they are automated (middleware/site.ts), and
    // a headless browser says so. These tests are about the interface.
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  },
  webServer: {
    command: "bun run build && bun run start --host 127.0.0.1 --port 3127",
    url: "http://127.0.0.1:3127",
    reuseExistingServer: false,
    timeout: 180000,
  },
});
