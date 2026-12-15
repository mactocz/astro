// The server of the browser tests (`npm run test:e2e`; playwright.config.ts starts and stops it) and of the access tests
// (`npm run test:access`; tests/access/support/server.ts): builds the app and serves the build on port 4322, or on
// E2E_SERVER_PORT, against a LOCAL Supabase, from SUPABASE_URL and SUPABASE_KEY.
// The build copies the variables of the project (.dev.vars or .env, which in the main checkout point to the hosted
// database) into dist/server/.dev.vars, and the preview reads that copy. So after the build the copy is overwritten with
// exactly the two local values, and the files of the project are left alone. The copy stays that way until the next build.

import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { readLocalSupabaseEnv } from "./local-supabase.mjs";

const PORT = process.env.E2E_SERVER_PORT ?? "4322";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ASTRO = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));

function abort(message) {
  console.error(`e2e server: ${message}`);
  process.exit(1);
}

// Before the build and before any request.
if (!/^\d{1,5}$/.test(PORT)) {
  abort("E2E_SERVER_PORT must be a port number");
}
let local;
try {
  local = readLocalSupabaseEnv(process.env, ["SUPABASE_URL", "SUPABASE_KEY"]);
} catch (error) {
  abort(error.message);
}
if (Object.values(local).some((value) => /['\r\n]/.test(value))) {
  abort("SUPABASE_URL and SUPABASE_KEY must not hold a quote or a line break");
}

function astro(args, env = {}) {
  return spawn(process.execPath, [ASTRO, ...args], { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
}

function exitCode(child) {
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => {
      resolve(code ?? 1);
    });
  });
}

const built = await exitCode(astro(["build"]));
if (built !== 0) {
  abort(`astro build failed with code ${built}`);
}

const devVars = Object.entries(local)
  .map(([name, value]) => `${name}='${value}'\n`)
  .join("");
await writeFile(new URL("../dist/server/.dev.vars", import.meta.url), devVars);

// In the foreground, so that Playwright can stop it: under an agent `astro preview` would detach into the background.
// `--ignore-lock` starts it beside a preview of the author, without touching the lock file of that one.
const preview = astro(["preview", "--port", PORT, "--ignore-lock"], { ASTRO_PREVIEW_BACKGROUND: "1" });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    preview.kill(signal);
  });
}
process.exit(await exitCode(preview));
