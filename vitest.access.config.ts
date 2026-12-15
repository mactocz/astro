import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The access tests (`npm run test:access`): they build the app, serve it on a port of their own and ask it over HTTP, so
// they run in Node, apart from `npm test`, which does not pick them up. They need SUPABASE_URL, SUPABASE_KEY and
// SUPABASE_SERVICE_ROLE_KEY of a LOCAL stack.

// Everything these tests talk to is on this machine: with HTTP_PROXY set and no exception, a request for localhost may
// go to the proxy. The workers and the server they start inherit this.
process.env.NO_PROXY = [process.env.NO_PROXY, "localhost", "127.0.0.1"].filter(Boolean).join(",");

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/access/**/*.test.ts"],
    environment: "node",
    // One server and one local database for every file.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
