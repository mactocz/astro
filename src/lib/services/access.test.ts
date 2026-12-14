import { describe, expect, it } from "vitest";
import {
  decideAccess,
  EMPLOYEE_HOME,
  homePath,
  parseRole,
  PLANNER_HOME,
  requestPathname,
  SIGN_IN_PATH,
  signInPageRedirect,
  startPageRedirect,
  type AccessDecision,
} from "@/lib/services/access";
import { expectDeterministic } from "@/lib/testing/determinism";
import type { Role } from "@/types";

interface Actor {
  signedIn: boolean;
  role: Role | null;
}

const actors = {
  anonymous: { signedIn: false, role: null },
  "signed in without a role": { signedIn: true, role: null },
  employee: { signedIn: true, role: "employee" },
  planner: { signedIn: true, role: "planner" },
} satisfies Record<string, Actor>;
type ActorName = keyof typeof actors;
const actorNames = Object.keys(actors) as ActorName[];

const allowed: AccessDecision = { allowed: true };
const unauthenticated: AccessDecision = { allowed: false, reason: "unauthenticated" };
const forbidden: AccessDecision = { allowed: false, reason: "forbidden" };

function access(pathname: string, actor: ActorName): AccessDecision {
  return decideAccess({ pathname, ...actors[actor] });
}

// The planner-only outcome per actor: anonymous is asked to sign in, everyone but the planner is turned away.
function expectPlannerOnly(pathname: string) {
  expect(access(pathname, "anonymous")).toStrictEqual(unauthenticated);
  expect(access(pathname, "signed in without a role")).toStrictEqual(forbidden);
  expect(access(pathname, "employee")).toStrictEqual(forbidden);
  expect(access(pathname, "planner")).toStrictEqual(allowed);
}

const layers: Record<string, { paths: string[]; outcomes: Record<ActorName, AccessDecision> }> = {
  public: {
    paths: [
      "/",
      "/auth/signin",
      "/api/auth/signin",
      "/api/auth/signout",
      "/auth/set-password",
      "/api/auth/set-password",
      "/access-denied",
    ],
    outcomes: { anonymous: allowed, "signed in without a role": allowed, employee: allowed, planner: allowed },
  },
  "any-role": {
    paths: ["/dashboard", "/my-schedule", "/my-absences", "/api/my-absences"],
    outcomes: {
      anonymous: unauthenticated,
      "signed in without a role": forbidden,
      employee: allowed,
      planner: allowed,
    },
  },
  "planner-only": {
    paths: ["/employees", "/some/unlisted/page"],
    outcomes: {
      anonymous: unauthenticated,
      "signed in without a role": forbidden,
      employee: forbidden,
      planner: allowed,
    },
  },
};

describe("decideAccess layer matrix", () => {
  const cases = Object.entries(layers).flatMap(([layer, { paths, outcomes }]) =>
    paths.flatMap((pathname) => actorNames.map((actor) => ({ layer, pathname, actor, expected: outcomes[actor] }))),
  );

  it.each(cases)("$layer $pathname as $actor", ({ pathname, actor, expected }) => {
    expect(access(pathname, actor)).toStrictEqual(expected);
  });

  it("ignores a role when the user is not signed in", () => {
    expect(decideAccess({ pathname: "/dashboard", signedIn: false, role: "planner" })).toStrictEqual(unauthenticated);
    expect(decideAccess({ pathname: "/employees", signedIn: false, role: "planner" })).toStrictEqual(unauthenticated);
    expect(decideAccess({ pathname: "/auth/signin", signedIn: false, role: "planner" })).toStrictEqual(allowed);
  });

  it("gives the same result on repeated calls", () => {
    for (const pathname of ["/", "/dashboard", EMPLOYEE_HOME, "/employees", "/dashboard/x"]) {
      for (const actor of actorNames) {
        expectDeterministic(decideAccess, { pathname, ...actors[actor] });
      }
    }
  });
});

describe("decideAccess trailing slash", () => {
  it.each([
    "/auth/signin",
    "/api/auth/signout",
    "/auth/set-password",
    "/api/auth/set-password",
    "/access-denied",
    "/dashboard",
    "/my-schedule",
    "/my-absences",
    "/api/my-absences",
    "/employees",
    "/absences",
    "/api/absences",
  ])("%s accepts a single trailing slash and decides the same", (pathname) => {
    for (const actor of actorNames) {
      const input = { pathname, ...actors[actor] };
      expectDeterministic(decideAccess, input, { variants: [{ ...input, pathname: `${pathname}/` }] });
    }
  });

  it("keeps the root public and does not turn it into an empty path", () => {
    for (const actor of actorNames) {
      expect(access("/", actor)).toStrictEqual(allowed);
    }
  });
});

// Each group lists spellings that must NOT reach a public or any-role entry; they fall into planner-only instead.
const lookalikes: Record<string, string[]> = {
  "a different letter case": [
    "/Dashboard",
    "/DASHBOARD",
    "/Auth/signin",
    "/auth/Signin",
    "/API/auth/signout",
    "/Auth/set-password",
    "/api/auth/Set-Password",
    "/Access-Denied",
  ],
  "a longer last segment": [
    "/dashboardx",
    "/auth/signin2",
    "/api/auth/signout-all",
    "/auth/set-password2",
    "/api/auth/set-passwords",
    "/access-deniedx",
  ],
  "an extra segment": [
    "/dashboard/x",
    "/auth/signin/extra",
    "/api/auth/signin/x",
    "/auth/set-password/x",
    "/api/auth/set-password/x",
    "/access-denied/x",
  ],
  "a percent sign": ["/%64ashboard", "/dashboard%2F", "/dashboard%2f", "/auth/%73ignin", "/dashboard%00"],
  "a backslash": ["/a\\b", "/auth\\signin", "/dashboard\\", "/api\\auth\\signout"],
  "an empty segment": ["//dashboard", "/auth//signin", "/dashboard//", "/auth/signin//", "//", "///"],
  "a dot segment": [
    "/auth/signin/../../planner",
    "/dashboard/..",
    "/dashboard/../auth/signin",
    "/auth/../dashboard",
    "/./dashboard",
    "/dashboard/.",
    "/dashboard/./",
    "/auth/signin/..",
    "/.",
    "/..",
  ],
  "a control character": [
    "/dashboard\n",
    "/dashboard\t",
    "/dashboard\r",
    "/dashboard\u0000",
    "/dashboard\u007f",
    "/dashboard\u0085",
    "/auth/signin\n",
    "/\u0000",
  ],
  "surrounding whitespace": ["/dashboard ", " /dashboard", "/ dashboard", "/auth/signin "],
  "no leading slash": ["dashboard", "auth/signin", "api/auth/signout", "access-denied", "", " "],
  "an inherited object key": ["/constructor", "/__proto__", "/toString", "/hasOwnProperty", "constructor", "__proto__"],
};

describe("decideAccess path hygiene", () => {
  describe.each(Object.entries(lookalikes))("a path with %s", (_group, paths) => {
    it.each(paths)("%j never gets public or shared access", (pathname) => {
      expectPlannerOnly(pathname);
    });
  });
});

// Addresses that Astro decodes and normalizes into another path: its router runs the planner's route of the raw
// segments, while `context.url.pathname` reads an open one. The gate gets the path as it arrived, so they stay the
// planner's. The list is what reached a planner's page or route before (research of testing-access-matrix, §1).
describe("requestPathname", () => {
  const origin = "http://localhost:4321";
  const id = "0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90";

  it.each([
    "/employees/..%5C..%5Cauth%5Csignin",
    "/shifts/..%5C..%5Cauth%5Csignin",
    "/schedules/..%5C..%5Cauth%5Csignin",
    "/absences/..%5C..%5Cauth%5Csignin",
    "/schedules/%252e%252e",
    "/api/employees/..%5Cauth%5Csignout",
    "/api/shifts/..%5Cauth%5Csignout",
    "/api/schedules/..%5Cauth%5Csignout",
    "/api/absences/..%5Cauth%5Csignout",
    // The same with a target of any signed-in role.
    "/schedules/..%5Cmy-absences",
    "/employees/..%5C..%5Cdashboard",
    `/schedules/..%5C..%5Cauth%5Csignin/assign`,
  ])("keeps %s as it arrived, which only the planner may open", (path) => {
    const pathname = requestPathname(`${origin}${path}`);

    expect(pathname).toBe(path);
    expectPlannerOnly(pathname);
  });

  it.each([
    ["/", "/"],
    ["/dashboard", "/dashboard"],
    ["/my-schedule/", "/my-schedule/"],
    ["/auth/signin?error=failed", "/auth/signin"],
    ["/500?x=%5C", "/500"],
    [`/employees/${id}`, `/employees/${id}`],
  ])("gives the path of %s without its query", (address, path) => {
    expect(requestPathname(`${origin}${address}`)).toBe(path);
  });
});

describe("decideAccess default deny", () => {
  it.each([
    "/employees",
    "/employees/new",
    "/employees/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/employees",
    "/api/employees/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/employees/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/invite",
    "/shifts",
    "/shifts/new",
    "/shifts/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/shifts",
    "/api/shifts/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/schedules",
    "/schedules/new",
    "/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/schedules",
    "/api/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/assign",
    "/api/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/assignments",
    "/api/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/approve",
    "/api/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/generated",
    "/api/schedules/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/versions",
    "/absences",
    "/absences/new",
    "/absences/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/absences",
    "/api/absences/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/absences/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90/decision",
    // Only the exact paths of the employee's pages and route are open, not their neighbours.
    "/my-schedules",
    "/my-schedule/x",
    "/my-absence",
    "/my-absences/new",
    "/api/my-absences/0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90",
    "/api/my-absence",
    "/favicon.ico",
    "/robots.txt",
    "/_image",
    "/_server-islands/Example",
    "/api/unlisted",
    "/some/unlisted/page",
  ])("%s is planner-only", (pathname) => {
    expectPlannerOnly(pathname);
  });
});

describe("the employee's home", () => {
  it("is the schedule page, which an employee may open", () => {
    expect(EMPLOYEE_HOME).toBe("/my-schedule");
    expect(access(EMPLOYEE_HOME, "employee")).toStrictEqual(allowed);
  });
});

describe("homePath", () => {
  // The two fallbacks the app has: after a sign-in and after a password is set.
  const fallbacks = ["/", "/dashboard"];

  it.each(fallbacks)("sends an employee to their schedule instead of %s", (fallback) => {
    expect(homePath("employee", fallback)).toBe(EMPLOYEE_HOME);
  });

  it.each<[string, Role | null]>([
    ["the planner", "planner"],
    ["an account without a role", null],
  ])("leaves %s at the fallback", (_label, role) => {
    for (const fallback of fallbacks) {
      expect(homePath(role, fallback)).toBe(fallback);
    }
  });
});

describe("the planner's home", () => {
  it("is the panel, which only the planner may open", () => {
    expect(PLANNER_HOME).toBe("/planner");
    expectPlannerOnly(PLANNER_HOME);
  });
});

describe("startPageRedirect", () => {
  it.each<[ActorName, string | null]>([
    ["anonymous", null],
    ["signed in without a role", null],
    ["employee", EMPLOYEE_HOME],
    ["planner", PLANNER_HOME],
  ])("%s on the start page goes to %s", (actor, target) => {
    expect(startPageRedirect(actors[actor].role)).toBe(target);
  });
});

describe("signInPageRedirect", () => {
  it.each<[ActorName, string | null]>([
    ["anonymous", null],
    ["signed in without a role", "/"],
    ["employee", EMPLOYEE_HOME],
    ["planner", PLANNER_HOME],
  ])("%s on the sign-in page goes to %s", (actor, target) => {
    expect(signInPageRedirect(actors[actor].signedIn, actors[actor].role)).toBe(target);
  });

  it("keeps a visitor without a session on the form, whatever role is claimed", () => {
    expect(signInPageRedirect(false, "planner")).toBeNull();
  });

  it("is the page everybody may open", () => {
    expect(SIGN_IN_PATH).toBe("/auth/signin");
    for (const actor of actorNames) {
      expect(access(SIGN_IN_PATH, actor)).toStrictEqual(allowed);
    }
  });
});

describe("parseRole", () => {
  it.each(["planner", "employee"] as const)("accepts %s", (role) => {
    expect(parseRole(role)).toBe(role);
  });

  it.each<[string, unknown]>([
    ["undefined", undefined],
    ["null", null],
    ["an empty string", ""],
    ["a different letter case", "Planner"],
    ["upper case", "PLANNER"],
    ["a capitalised employee", "Employee"],
    ["a leading space", " planner"],
    ["a trailing space", "planner "],
    ["a trailing newline", "employee\n"],
    ["an unknown role", "admin"],
    ["zero", 0],
    ["a number", 1],
    ["NaN", NaN],
    ["true", true],
    ["an empty array", []],
    ["an array holding a role", ["planner"]],
    ["an empty object", {}],
    ["an object holding a role", { role: "planner" }],
    ["an object that stringifies to a role", { toString: () => "planner" }],
  ])("rejects %s", (_label, value) => {
    expect(parseRole(value)).toBeNull();
  });
});

describe("an unrecognised role", () => {
  it.each<[string, unknown]>([
    ["admin", "admin"],
    ["Planner", "Planner"],
    ["PLANNER", "PLANNER"],
    ["a missing value", undefined],
    ["null", null],
  ])("%s is treated like no role: forbidden outside the public layer", (_label, raw) => {
    const role = parseRole(raw);

    expect(role).toBeNull();
    expect(decideAccess({ pathname: "/dashboard", signedIn: true, role })).toStrictEqual(forbidden);
    expect(decideAccess({ pathname: "/employees", signedIn: true, role })).toStrictEqual(forbidden);
    expect(decideAccess({ pathname: "/auth/signin", signedIn: true, role })).toStrictEqual(allowed);
    expect(decideAccess({ pathname: "/", signedIn: true, role })).toStrictEqual(allowed);
  });
});
