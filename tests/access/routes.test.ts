import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ACTORS,
  API_REFUSALS,
  CRAFTED_SEGMENTS,
  hasParameter,
  LAYER_ALLOWS,
  PAGE_REFUSALS,
  probesOf,
  PUBLIC_FILES,
  ROUTE_ACCESS,
  samplePath,
  type Actor,
  type Method,
  type Outcome,
  type Probe,
} from "@/lib/testing/access-routes";
import type { Role } from "@/types";
import {
  createAccount,
  linkEmployee,
  localSupabase,
  removeTestData,
  serviceClient,
  type ServiceClient,
} from "./support/database";
import { send, sendRaw, signIn, type Answer } from "./support/http";
import { BASE_URL, startServer, type AppServer } from "./support/server";

// Every declared method of every route, asked by every actor of the built app, and the same again with addresses
// crafted to get past the gate. The expectations are those of src/lib/testing/access-routes.ts.

type SignedActor = Exclude<Actor, "anonymous">;

const ROLES: Readonly<Record<SignedActor, Role | null>> = { no_role: null, employee: "employee", planner: "planner" };
const SIGNED_ACTORS = ACTORS.filter((actor): actor is SignedActor => actor !== "anonymous");
const TURNED_AWAY = ["anonymous", "no_role", "employee"] as const;

const cells = Object.entries(ROUTE_ACCESS).flatMap(([pattern, route]) =>
  probesOf(route).map(([method, probe]) => ({ pattern, layer: route.layer, method, probe })),
);

const plain = cells.flatMap((cell) => ACTORS.map((actor) => ({ ...cell, actor, path: samplePath(cell.pattern) })));

// Generated from the declaration, so a new route with a parameter gets them by itself.
const crafted = cells
  .filter(({ pattern }) => hasParameter(pattern))
  .flatMap((cell) =>
    CRAFTED_SEGMENTS.flatMap((segment) =>
      ACTORS.filter((actor) => !LAYER_ALLOWS[cell.layer][actor]).map((actor) => ({
        ...cell,
        actor,
        path: samplePath(cell.pattern, segment),
      })),
    ),
  );

// What answers outside src/pages and still goes through the gate: two built-in routes of Astro and paths that are no
// route. No route is declared for them, so they are the planner's.
const OUTSIDE_PATHS: readonly string[] = [
  "/_image?href=%2Ffavicon.png",
  "/_server-islands/x",
  "/no-such-page",
  "/api/no-such-route",
];

const refusedOutside = OUTSIDE_PATHS.flatMap((path) =>
  TURNED_AWAY.map((actor) => ({
    path,
    actor,
    outcome: (path.startsWith("/api/") ? API_REFUSALS : PAGE_REFUSALS)[actor],
  })),
);

// A backslash and a dot segment, plain and in percent-encoding, as a client that sends the address as it is written. A
// parser reads each as the address it collapses to, so the gate and the router both have to run that one: the answer is
// the answer for the collapsed address, never the page of a route the gate did not judge.
const RAW_TARGETS: readonly string[] = [
  String.raw`/employees/..\..\auth\signin`,
  "/employees/%2e%2e/",
  "/employees/%2E%2e/auth/signin",
];

const rawProbes = RAW_TARGETS.flatMap((target) => TURNED_AWAY.map((actor) => ({ target, actor })));

const gist = ({ status, location, body }: Answer) => ({ status, location, denied: body.includes("Brak dostępu") });

function errorCodeOf({ contentType, body }: Answer): string | undefined {
  if (!contentType.startsWith("application/json")) {
    return undefined;
  }
  const parsed = JSON.parse(body) as { error?: unknown };
  return typeof parsed.error === "string" ? parsed.error : undefined;
}

/** What an answer says about access: the status, the code of a JSON body and the target of a redirect. */
function outcomeOf(answer: Answer): Outcome {
  const outcome: Outcome = { status: answer.status };
  const error = errorCodeOf(answer);
  if (error !== undefined) {
    outcome.error = error;
  }
  if (answer.location !== null) {
    outcome.location = answer.location;
  }
  return outcome;
}

function expectAnswer(path: string, answer: Answer, outcome: Outcome) {
  expect(outcomeOf(answer)).toStrictEqual(outcome);
  // A page has no error code: the text of the denial page tells a refusal of the gate from any other 401 or 403.
  if (!path.startsWith("/api/") && (outcome.status === 401 || outcome.status === 403)) {
    expect(answer.body).toContain("Brak dostępu");
  }
}

describe("the routes of the built app", () => {
  const runId = Date.now();
  // The Cookie header of each actor, signed in once for the whole run: local Auth allows 30 sign-ins in 5 minutes.
  const sessions: Record<Actor, string> = { anonymous: "", no_role: "", employee: "", planner: "" };
  // signOut() revokes every session of an account, so the sign-out requests have accounts of their own.
  const leavingSessions: Record<Actor, string> = { ...sessions };
  let db: ServiceClient | undefined;
  let server: AppServer | undefined;

  beforeAll(async () => {
    // Before any request: only a Supabase on this machine will do.
    const local = localSupabase();
    // Before anything is removed: a port in use may mean that another run is at work.
    server = await startServer(local);
    const client = serviceClient(local);
    db = client;
    await server.ready();
    await removeTestData(client);

    for (const actor of SIGNED_ACTORS) {
      const role = ROLES[actor];
      const home = role === "employee" ? "/my-schedule" : "/";
      const account = await createAccount(client, `${runId}-${actor}`, role);
      if (actor === "employee") {
        await linkEmployee(client, runId, account.id);
      }
      sessions[actor] = await signIn(account, home);
      const leaving = await createAccount(client, `${runId}-${actor}-signout`, role);
      leavingSessions[actor] = await signIn(leaving, home);
    }
  }, 300_000);

  afterAll(async () => {
    try {
      await server?.stop();
    } finally {
      if (db) {
        await removeTestData(db);
      }
    }
  }, 60_000);

  function ask(method: Method, path: string, actor: Actor, { request, endsSessions }: Probe): Promise<Answer> {
    const cookie = (endsSessions ? leavingSessions : sessions)[actor];
    return send(`${path}${request.query ?? ""}`, { method, json: request.json, form: request.form, cookie });
  }

  it.each(plain)("$actor: $method $path", async ({ method, path, actor, probe }) => {
    expectAnswer(path, await ask(method, path, actor, probe), probe.expect[actor]);
  });

  it.each(crafted)(
    "$actor: $method $path is refused like the plain address",
    async ({ method, path, actor, probe }) => {
      expectAnswer(path, await ask(method, path, actor, probe), probe.expect[actor]);
    },
  );

  it.each(refusedOutside)("$actor: GET $path is refused", async ({ path, actor, outcome }) => {
    expectAnswer(path, await send(path, { method: "GET", cookie: sessions[actor] }), outcome);
  });

  // `fetch` would rewrite these addresses before it sent them, so they go through a socket.
  it.each(rawProbes)(
    "$actor: GET raw $target is answered as the address it collapses to",
    async ({ target, actor }) => {
      const collapsed = new URL(target, BASE_URL).pathname;

      const raw = await sendRaw(target, sessions[actor]);
      const plain = await send(collapsed, { method: "GET", cookie: sessions[actor] });

      expect(gist(raw)).toStrictEqual(gist(plain));
    },
  );

  // The control for the refusals above: the gate itself lets the planner through.
  it.each(OUTSIDE_PATHS)("planner: GET %s is not refused", async (path) => {
    const { status } = await send(path, { method: "GET", cookie: sessions.planner });

    expect([401, 403]).not.toContain(status);
  });
});

describe("the files served before the gate", () => {
  it("public/ holds the declared files and no other", async () => {
    const root = fileURLToPath(new URL("../../public", import.meta.url));
    const entries = await readdir(root, { recursive: true, withFileTypes: true });
    const files = entries
      .filter((entry) => !entry.isDirectory())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"));

    expect(files.sort()).toStrictEqual([...PUBLIC_FILES].sort());
  });
});
