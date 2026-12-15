import { spawn, spawnSync } from "node:child_process";
import { connect } from "node:net";
import { constants } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

// The app under test: scripts/e2e-server.mjs builds it and serves it against the local Supabase.

// A port of its own, beside 4321 of the dev server and 4322 of the browser tests.
export const PORT = 4323;
export const BASE_URL = `http://localhost:${PORT}`;

// The build is part of the start. Shorter than the hook that waits for it, so that a failure shows the output.
const START_TIMEOUT_MS = 240_000;
const STOP_TIMEOUT_MS = 15_000;

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SERVER_SCRIPT = fileURLToPath(new URL("../../../scripts/e2e-server.mjs", import.meta.url));

// Vitest puts variables of its own into process.env (NODE_ENV=test among them), which would change the build.
const VITEST_VARIABLES = /^(BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST|VITEST.*)$/;

function connects(host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port: PORT });
    const settle = (connected: boolean) => {
      socket.destroy();
      resolve(connected);
    };
    socket.once("connect", () => {
      settle(true);
    });
    socket.once("error", () => {
      settle(false);
    });
  });
}

// `localhost` is either of the two addresses.
async function portAnswers(): Promise<boolean> {
  const connected = await Promise.all(["127.0.0.1", "::1"].map(connects));
  return connected.includes(true);
}

async function signInPageAnswers(): Promise<boolean> {
  try {
    const response = await fetch(`${BASE_URL}/auth/signin`, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
    await response.text();
    return response.status === 200;
  } catch {
    // Nothing listens yet: the build is still running.
    return false;
  }
}

// Killing e2e-server.mjs alone would leave `astro preview` and workerd running, so the whole tree goes.
function killTree(pid: number): void {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // The group is gone already.
  }
}

export interface AppServer {
  /** Resolves once the app answers; rejects with the output of the server when it does not. */
  ready(): Promise<void>;
  /** Ends the whole process tree and checks that nothing is left on the port. */
  stop(): Promise<void>;
}

/**
 * Starts the build and the server, and answers at once, so that the caller can stop it whatever happens next. The app
 * gets no service-role key. Refuses to start when something answers on the port already: the requests would reach it,
 * and nobody knows which database it reads.
 */
export async function startServer(local: { SUPABASE_URL: string; SUPABASE_KEY: string }): Promise<AppServer> {
  if (await portAnswers()) {
    throw new Error(
      `something already answers on port ${PORT}: stop it first (a run that was interrupted may have left its server; ` +
        `Windows: netstat -ano | findstr :${PORT}, then taskkill /pid <pid> /t /f; Linux: lsof -ti :${PORT} | xargs kill)`,
    );
  }

  const inherited = Object.entries(process.env).filter(
    ([name]) => !VITEST_VARIABLES.test(name) && name !== "SUPABASE_SERVICE_ROLE_KEY",
  );
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(inherited),
    SUPABASE_URL: local.SUPABASE_URL,
    SUPABASE_KEY: local.SUPABASE_KEY,
    E2E_SERVER_PORT: String(PORT),
  };
  const child = spawn(process.execPath, [SERVER_SCRIPT], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    // Outside Windows, a process group of its own is what lets `killTree` reach the grandchildren.
    detached: process.platform !== "win32",
  });

  // A run that is interrupted (Ctrl+C, a crash) never reaches `stop()`, and on POSIX the server has a process group of its
  // own that the signal does not reach: without these it keeps the port, and the next run refuses to start.
  const endTree = () => {
    if (child.pid !== undefined) {
      killTree(child.pid);
    }
  };
  const onSignal = (signal: NodeJS.Signals) => {
    endTree();
    process.exit(128 + constants.signals[signal]);
  };
  process.once("exit", endTree);
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  // The end of what the build and the server say, for the message of a failed start.
  let output = "";
  const keep = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-4_000);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("error", (error) => {
    output += error.message;
  });

  return {
    async ready() {
      const deadline = Date.now() + START_TIMEOUT_MS;
      while (child.exitCode === null && child.signalCode === null && Date.now() < deadline) {
        if (await signInPageAnswers()) {
          return;
        }
        await delay(1_000);
      }
      throw new Error(`the app did not start on port ${PORT}:\n${output}`);
    },

    async stop() {
      process.off("exit", endTree);
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
      endTree();
      const deadline = Date.now() + STOP_TIMEOUT_MS;
      while (await portAnswers()) {
        if (Date.now() > deadline) {
          throw new Error(`something still answers on port ${PORT} after the run`);
        }
        await delay(500);
      }
    },
  };
}
