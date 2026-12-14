// Who every route of `src/pages` is meant to be open to. Written from the documents (the route table of README.md and
// the access rules of CLAUDE.md), not from `src/lib/services/access.ts`, so that the test which compares the two is not
// the code confirming itself. A new page, endpoint or method has to be added here: `access-matrix.test.ts` fails until
// it is. No imports of the app and none of `astro:*`: this file loads both in workerd and in Node.

/** `public`: everybody. `any-role`: the employee and the planner. `planner`: the planner alone. */
export type Layer = "public" | "any-role" | "planner";

export type Actor = "anonymous" | "no_role" | "employee" | "planner";

/** A page is listed with `GET` (every method runs its frontmatter), an endpoint with the methods it exports. */
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "ALL";

export interface RouteAccess {
  layer: Layer;
  methods: readonly Method[];
}

export const ACTORS: readonly Actor[] = ["anonymous", "no_role", "employee", "planner"];

/** Whom the gate lets through to a route of each layer. */
export const LAYER_ALLOWS: Readonly<Record<Layer, Readonly<Record<Actor, boolean>>>> = {
  public: { anonymous: true, no_role: true, employee: true, planner: true },
  "any-role": { anonymous: false, no_role: false, employee: true, planner: true },
  planner: { anonymous: false, no_role: false, employee: false, planner: true },
};

const page = (layer: Layer): RouteAccess => ({ layer, methods: ["GET"] });
const endpoint = (layer: Layer, ...methods: Method[]): RouteAccess => ({ layer, methods });

/** The routes by their pattern, as Astro names it: `[id]` for a parameter, no `index`. */
export const ROUTE_ACCESS: Readonly<Record<string, RouteAccess>> = {
  "/": page("public"),
  "/access-denied": page("public"),
  "/auth/signin": page("public"),
  "/auth/set-password": page("public"),
  "/api/auth/signin": endpoint("public", "POST"),
  "/api/auth/signout": endpoint("public", "POST"),
  "/api/auth/set-password": endpoint("public", "POST"),

  // The planner gets only a message on the two pages of the employee, and a refusal of its own from their route.
  "/dashboard": page("any-role"),
  "/my-schedule": page("any-role"),
  "/my-absences": page("any-role"),
  "/api/my-absences": endpoint("any-role", "POST", "DELETE"),

  "/500": page("planner"),
  "/planner": page("planner"),

  "/employees": page("planner"),
  "/employees/new": page("planner"),
  "/employees/[id]": page("planner"),
  "/api/employees": endpoint("planner", "POST"),
  "/api/employees/[id]": endpoint("planner", "PUT"),
  "/api/employees/[id]/invite": endpoint("planner", "POST"),

  "/shifts": page("planner"),
  "/shifts/new": page("planner"),
  "/shifts/[id]": page("planner"),
  "/api/shifts": endpoint("planner", "POST"),
  "/api/shifts/[id]": endpoint("planner", "PUT"),

  "/schedules": page("planner"),
  "/schedules/new": page("planner"),
  "/schedules/[id]": page("planner"),
  "/schedules/[id]/assign": page("planner"),
  "/api/schedules": endpoint("planner", "POST"),
  "/api/schedules/[id]": endpoint("planner", "PUT", "DELETE"),
  "/api/schedules/[id]/approve": endpoint("planner", "POST"),
  "/api/schedules/[id]/assignments": endpoint("planner", "POST", "DELETE"),
  "/api/schedules/[id]/generated": endpoint("planner", "POST", "DELETE"),
  "/api/schedules/[id]/versions": endpoint("planner", "POST"),

  "/absences": page("planner"),
  "/absences/new": page("planner"),
  "/absences/[id]": page("planner"),
  "/api/absences": endpoint("planner", "POST"),
  "/api/absences/[id]": endpoint("planner", "PUT", "DELETE"),
  "/api/absences/[id]/decision": endpoint("planner", "POST"),
};

/** The UUID that stands for a parameter in a sample request. No row has it. */
export const SAMPLE_ID = "0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90";

const PARAMETER = /\[[^\]]+\]/g;

export const hasParameter = (pattern: string): boolean => pattern.search(PARAMETER) !== -1;

/** The path of one request to the route: `segment` in place of each parameter. */
export function samplePath(pattern: string, segment: string = SAMPLE_ID): string {
  return pattern.replace(PARAMETER, () => segment);
}

/**
 * What can stand in place of a parameter to make Astro read the address as another one than it runs: an encoded
 * backslash or a twice encoded dot segment, aiming at a public page and at a page of any role.
 */
export const CRAFTED_SEGMENTS: readonly string[] = ["..%5C..%5Cauth%5Csignin", "%252e%252e", "..%5C..%5Cdashboard"];
