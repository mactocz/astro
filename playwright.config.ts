import { defineConfig, devices } from "@playwright/test";
import { STORAGE_STATE } from "./e2e/support/run";

// The browser tests (`npm run test:e2e`). They need SUPABASE_URL, SUPABASE_KEY and SUPABASE_SERVICE_ROLE_KEY of a LOCAL
// stack, and once on a machine `npx playwright install chromium`. The server is built for them by scripts/e2e-server.mjs.

const BASE_URL = "http://localhost:4322";

// Everything these tests talk to is on this machine. With HTTP_PROXY set and no exception, Playwright sends even requests
// for localhost to the proxy: the wait for the server then takes an answer of the proxy for one of the app, and
// `route.fetch()` would not reach the app. The workers and the server inherit this.
process.env.NO_PROXY = [process.env.NO_PROXY, "localhost", "127.0.0.1"].filter(Boolean).join(",");

export default defineConfig({
  testDir: "e2e",
  // One server and one local database for every test.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: "auth.setup.ts", teardown: "cleanup" },
    { name: "cleanup", testMatch: "cleanup.teardown.ts" },
    {
      name: "chromium",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
    },
  ],
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `${BASE_URL}/auth/signin`,
    // Never a server that is running already: nobody knows which database it reads.
    reuseExistingServer: false,
    // The build is part of the start.
    timeout: 240_000,
  },
});
