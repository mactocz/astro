// Who every route of `src/pages` is meant to be open to, and what each actor gets from it. Written from the documents
// (the route table of README.md and the access rules of CLAUDE.md), not from `src/lib/services/access.ts` or from what
// the app answers, so that the tests which compare them are not the code confirming itself. A new page, endpoint or
// method has to be added here with a request and an outcome for every actor: `access-matrix.test.ts` (`npm test`) fails
// until it is, and `tests/access/routes.test.ts` (`npm run test:access`) sends the requests. No imports of the app and
// none of `astro:*`: this file loads both in workerd and in Node.

/** `public`: everybody. `any-role`: the employee and the planner. `planner`: the planner alone. */
export type Layer = "public" | "any-role" | "planner";

export type Actor = "anonymous" | "no_role" | "employee" | "planner";

/** A page is listed with `GET` (every method runs its frontmatter), an endpoint with the methods it exports. */
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "ALL";

/** What a request is answered with. A field that is not named has to be absent from the answer. */
export interface Outcome {
  status: number;
  /** The `error` code of a JSON answer. */
  error?: string;
  /** Where a redirect leads. */
  location?: string;
}

export interface ProbeRequest {
  /** Appended to the path, from the "?" on. */
  query?: string;
  /** Sent as a JSON body. */
  json?: unknown;
  /** Sent as a form body. */
  form?: Readonly<Record<string, string>>;
}

/** One method of a route: a request that changes nothing in the database, and what each actor gets for it. */
export interface Probe {
  request: ProbeRequest;
  expect: Readonly<Record<Actor, Outcome>>;
  /** The request signs its account out of every session, so it is sent with a session that nothing else uses. */
  endsSessions?: boolean;
}

export interface RouteAccess {
  layer: Layer;
  methods: Readonly<Partial<Record<Method, Probe>>>;
}

export const ACTORS: readonly Actor[] = ["anonymous", "no_role", "employee", "planner"];

/** Whom the gate lets through to a route of each layer. */
export const LAYER_ALLOWS: Readonly<Record<Layer, Readonly<Record<Actor, boolean>>>> = {
  public: { anonymous: true, no_role: true, employee: true, planner: true },
  "any-role": { anonymous: false, no_role: false, employee: true, planner: true },
  planner: { anonymous: false, no_role: false, employee: false, planner: true },
};

/** The UUID that stands for a parameter in a sample request. No row has it. */
export const SAMPLE_ID = "0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90";

type Refusals = Readonly<Record<Exclude<Actor, "planner">, Outcome>>;

/** What those turned away get for a page: the denial page "Brak dostępu", which has no error code. */
export const PAGE_REFUSALS: Refusals = {
  anonymous: { status: 401 },
  no_role: { status: 403 },
  employee: { status: 403 },
};

const UNAUTHENTICATED: Outcome = { status: 401, error: "unauthenticated" };
const FORBIDDEN: Outcome = { status: 403, error: "forbidden" };

/** The same for a path under /api/: JSON with a code. */
export const API_REFUSALS: Refusals = { anonymous: UNAUTHENTICATED, no_role: FORBIDDEN, employee: FORBIDDEN };

const everyone = (outcome: Outcome): Probe["expect"] => ({
  anonymous: outcome,
  no_role: outcome,
  employee: outcome,
  planner: outcome,
});

const page = (layer: Layer, expect: Probe["expect"]): RouteAccess => ({
  layer,
  methods: { GET: { request: {}, expect } },
});

const endpoint = (layer: Layer, methods: RouteAccess["methods"]): RouteAccess => ({ layer, methods });

const plannerPage = (status: number): RouteAccess => page("planner", { ...PAGE_REFUSALS, planner: { status } });

/**
 * A method of the planner. What the planner gets comes from the handler (the body is refused, or no row has the id),
 * which shows that the gate let the request through.
 */
const plannerCall = (planner: Outcome, request: ProbeRequest = {}): Probe => ({
  request,
  expect: { ...API_REFUSALS, planner },
});

/** A page of the employee. The planner gets it too, with nothing but a message. */
const anyRolePage = (): RouteAccess =>
  page("any-role", {
    anonymous: PAGE_REFUSALS.anonymous,
    no_role: PAGE_REFUSALS.no_role,
    employee: { status: 200 },
    planner: { status: 200 },
  });

/** A JSON body with no field in it. */
const EMPTY_BODY: ProbeRequest = { json: {} };

/** The routes by their pattern, as Astro names it: `[id]` for a parameter, no `index`. */
export const ROUTE_ACCESS: Readonly<Record<string, RouteAccess>> = {
  // With a session the start page sends a role to its own part of the app; an account without a role stays.
  "/": page("public", {
    anonymous: { status: 200 },
    no_role: { status: 200 },
    employee: { status: 302, location: "/my-schedule" },
    planner: { status: 302, location: "/planner" },
  }),
  // Opened directly, the denial page answers as a denial.
  "/access-denied": page("public", {
    anonymous: { status: 401 },
    no_role: { status: 403 },
    employee: { status: 403 },
    planner: { status: 403 },
  }),
  // Nobody with a session gets the form, whatever their role.
  "/auth/signin": page("public", {
    anonymous: { status: 200 },
    no_role: { status: 302, location: "/" },
    employee: { status: 302, location: "/my-schedule" },
    planner: { status: 302, location: "/planner" },
  }),
  // Without a token in the address the page says that the link is invalid.
  "/auth/set-password": page("public", everyone({ status: 400 })),
  "/api/auth/signin": endpoint("public", {
    POST: { request: { form: {} }, expect: everyone({ status: 302, location: "/auth/signin?error=failed" }) },
  }),
  "/api/auth/signout": endpoint("public", {
    POST: { request: {}, expect: everyone({ status: 302, location: "/" }), endsSessions: true },
  }),
  "/api/auth/set-password": endpoint("public", {
    POST: { request: EMPTY_BODY, expect: everyone({ status: 400, error: "invalid_link" }) },
  }),

  // The planner gets only a message on the two pages of the employee, and a refusal of its own from their route.
  "/dashboard": anyRolePage(),
  "/my-schedule": anyRolePage(),
  "/my-absences": anyRolePage(),
  "/api/my-absences": endpoint("any-role", {
    POST: {
      request: EMPTY_BODY,
      expect: {
        anonymous: UNAUTHENTICATED,
        no_role: FORBIDDEN,
        employee: { status: 422 },
        planner: FORBIDDEN,
      },
    },
    DELETE: {
      request: { query: `?id=${SAMPLE_ID}` },
      expect: {
        anonymous: UNAUTHENTICATED,
        no_role: FORBIDDEN,
        // A row that is not there counts as removed.
        employee: { status: 200 },
        planner: FORBIDDEN,
      },
    },
  }),

  "/500": plannerPage(500),
  "/planner": plannerPage(200),

  "/employees": plannerPage(200),
  "/employees/new": plannerPage(200),
  "/employees/[id]": plannerPage(404),
  "/api/employees": endpoint("planner", { POST: plannerCall({ status: 422 }, EMPTY_BODY) }),
  "/api/employees/[id]": endpoint("planner", {
    PUT: plannerCall({ status: 404, error: "not_found" }, EMPTY_BODY),
  }),
  // The app under test has no service-role key.
  "/api/employees/[id]/invite": endpoint("planner", {
    POST: plannerCall({ status: 503, error: "not_configured" }),
  }),

  "/shifts": plannerPage(200),
  "/shifts/new": plannerPage(200),
  "/shifts/[id]": plannerPage(404),
  "/api/shifts": endpoint("planner", { POST: plannerCall({ status: 422 }, EMPTY_BODY) }),
  "/api/shifts/[id]": endpoint("planner", { PUT: plannerCall({ status: 422 }, EMPTY_BODY) }),

  "/schedules": plannerPage(200),
  "/schedules/new": plannerPage(200),
  "/schedules/[id]": plannerPage(404),
  "/schedules/[id]/assign": plannerPage(404),
  "/api/schedules": endpoint("planner", { POST: plannerCall({ status: 422 }, EMPTY_BODY) }),
  "/api/schedules/[id]": endpoint("planner", {
    PUT: plannerCall({ status: 422 }, EMPTY_BODY),
    DELETE: plannerCall({ status: 404, error: "not_found" }),
  }),
  "/api/schedules/[id]/approve": endpoint("planner", {
    POST: plannerCall({ status: 422, error: "invalid_body" }, EMPTY_BODY),
  }),
  "/api/schedules/[id]/assignments": endpoint("planner", {
    POST: plannerCall({ status: 422 }, EMPTY_BODY),
    DELETE: plannerCall({ status: 422 }, EMPTY_BODY),
  }),
  "/api/schedules/[id]/generated": endpoint("planner", {
    POST: plannerCall({ status: 422, error: "invalid_body" }, EMPTY_BODY),
    // Nothing to remove, also for a schedule that is not there.
    DELETE: plannerCall({ status: 200 }),
  }),
  "/api/schedules/[id]/versions": endpoint("planner", { POST: plannerCall({ status: 404, error: "not_found" }) }),

  "/absences": plannerPage(200),
  "/absences/new": plannerPage(200),
  "/absences/[id]": plannerPage(404),
  "/api/absences": endpoint("planner", { POST: plannerCall({ status: 422 }, EMPTY_BODY) }),
  "/api/absences/[id]": endpoint("planner", {
    PUT: plannerCall({ status: 422 }, EMPTY_BODY),
    // The removal is idempotent.
    DELETE: plannerCall({ status: 200 }),
  }),
  "/api/absences/[id]/decision": endpoint("planner", {
    POST: plannerCall({ status: 422, error: "invalid_body" }, EMPTY_BODY),
  }),
};

/**
 * The files of `public/`. They are served before the app runs, so the gate never sees them and everybody may read them:
 * a new one is added here on purpose. `.assetsignore` is a setting of the upload.
 */
export const PUBLIC_FILES: readonly string[] = [".assetsignore", "favicon.png", "template.png"];

const METHODS: readonly Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "ALL"];

/** The declared methods of a route, each with its probe. */
export function probesOf(route: RouteAccess): [Method, Probe][] {
  return METHODS.flatMap((method): [Method, Probe][] => {
    const probe = route.methods[method];
    return probe ? [[method, probe]] : [];
  });
}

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
