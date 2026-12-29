import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60000,
  use: { baseURL: "http://127.0.0.1:3197", browserName: "chromium" },
  webServer: {
    command: "npm start -- -H 127.0.0.1 -p 3197",
    url: "http://127.0.0.1:3197/healthz",
    env: { DATABASE_URL: "postgresql://test:test@127.0.0.1:65534/test", NEXT_TELEMETRY_DISABLED: "1" },
    reuseExistingServer: false,
  },
});
