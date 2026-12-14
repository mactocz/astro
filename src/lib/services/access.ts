import type { Role } from "@/types";

export type AccessDenial = "unauthenticated" | "forbidden";
export type AccessDecision = { allowed: true } | { allowed: false; reason: AccessDenial };

type OpenLayer = "public" | "any-role";

/** The employee's own schedule (S-11), the page made for the employee role. */
export const EMPLOYEE_HOME = "/my-schedule";

/** The planner's panel, the page the planner works from. */
export const PLANNER_HOME = "/planner";

/** The sign-in page. */
export const SIGN_IN_PATH = "/auth/signin";

// Single source of truth for who may open which path. Every path not listed here is planner-only (default deny), so a
// new route stays closed until it is added on purpose. An object literal makes a duplicate key a compile error.
const OPEN_PATHS: Readonly<Record<string, OpenLayer>> = {
  "/": "public",
  [SIGN_IN_PATH]: "public",
  "/api/auth/signin": "public",
  "/api/auth/signout": "public",
  // The link in an invitation or password-reset e-mail is opened without a session; the token in it is the credential.
  "/auth/set-password": "public",
  "/api/auth/set-password": "public",
  "/access-denied": "public",
  "/dashboard": "any-role",
  // Open to the planner too: the page only tells them that it is the employee's, and reads nothing for them.
  [EMPLOYEE_HOME]: "any-role",
  // The employee's own absences (S-13): the page, with the same message for the planner, and its route, which turns every
  // role but the employee away itself. The absences of everybody (/absences, /api/absences) stay planner-only.
  "/my-absences": "any-role",
  "/api/my-absences": "any-role",
};

// A Map, not property access on the object, so an inherited key such as __proto__ can never match.
const OPEN_LAYER_BY_PATH: ReadonlyMap<string, OpenLayer> = new Map(Object.entries(OPEN_PATHS));

// No table path contains these, so a path that does is never "fixed up" (decoded, unescaped) into a table path. That
// holds only for a path nobody has decoded yet: see `requestPathname`.
const UNSAFE_CHARS = /[%\\\p{Cc}]/u;

/**
 * The path the gate has to judge: the one of the request as it arrived, percent-encoding kept, without the query. Not
 * `context.url.pathname`: Astro decodes the path for its router and normalizes it once more into `context.url`, so
 * `/employees/..%5C..%5Cauth%5Csignin` runs the route `/employees/[id]` while `context.url.pathname` reads
 * `/auth/signin`, and the gate would open one page while Astro serves another.
 */
export function requestPathname(requestUrl: string): string {
  return new URL(requestUrl).pathname;
}

/** The open layer a path belongs to, or undefined when it is planner-only. Matching is exact and case-sensitive. */
function findOpenLayer(pathname: string): OpenLayer | undefined {
  if (!pathname.startsWith("/") || UNSAFE_CHARS.test(pathname) || pathname.includes("//")) {
    return undefined;
  }
  if (pathname.split("/").some((segment) => segment === "." || segment === "..")) {
    return undefined;
  }
  // Checked on the original string above, so only one trailing slash can be left to drop here (never from "/").
  const normalized = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return OPEN_LAYER_BY_PATH.get(normalized);
}

/** Returns the role only for the exact strings "planner" and "employee"; anything else is not a role. */
export function parseRole(value: unknown): Role | null {
  return value === "planner" || value === "employee" ? value : null;
}

/**
 * Where a user of this role is sent: the employee to their schedule, everyone else to `fallback`, the target the caller
 * had before the employee got a page of their own.
 */
export function homePath(role: Role | null, fallback: string): string {
  return role === "employee" ? EMPLOYEE_HOME : fallback;
}

/**
 * Where the start page sends a user with a role: to their own part of the app. Null keeps the request on the start page,
 * which is what an anonymous visitor and an account without a role get.
 */
export function startPageRedirect(role: Role | null): string | null {
  if (role === "employee") {
    return EMPLOYEE_HOME;
  }
  return role === "planner" ? PLANNER_HOME : null;
}

/**
 * Where the sign-in page sends someone who is signed in already: to the part of the app their role has, or, without a
 * role, to the start page, which says so and has the way to sign out. Null keeps the request on the form.
 */
export function signInPageRedirect(signedIn: boolean, role: Role | null): string | null {
  return signedIn ? (startPageRedirect(role) ?? "/") : null;
}

/** Decides whether a request may open `pathname`. A role is only considered for signed-in users. */
export function decideAccess(input: { pathname: string; signedIn: boolean; role: Role | null }): AccessDecision {
  const layer = findOpenLayer(input.pathname);
  if (layer === "public") {
    return { allowed: true };
  }
  if (!input.signedIn) {
    return { allowed: false, reason: "unauthenticated" };
  }
  if (input.role === "planner" || (input.role === "employee" && layer === "any-role")) {
    return { allowed: true };
  }
  return { allowed: false, reason: "forbidden" };
}
