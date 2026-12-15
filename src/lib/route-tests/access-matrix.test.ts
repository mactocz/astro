import { describe, expect, it } from "vitest";
import { decideAccess, requestPathname, type AccessDecision } from "@/lib/services/access";
import {
  ACTORS,
  CRAFTED_SEGMENTS,
  hasParameter,
  LAYER_ALLOWS,
  ROUTE_ACCESS,
  samplePath,
  type Actor,
  type Layer,
} from "@/lib/testing/access-routes";

// Every route of the app has a declared access, and the gate gives each actor what the declaration says. The files are
// listed from the disk, so a page or an endpoint nobody declared fails here; nothing of them is run.

/**
 * The source of every file under `src/pages`, by its path. Keep the glob call below written with no type argument:
 * Vitest keeps this module out of its file cache only when its source holds exactly the call, name and opening bracket,
 * and that text must not stand in a comment, where it would hide a later type argument. Cached, the list of files
 * stays the one of the first run, and a new page passes unseen on every machine that has run the tests before.
 */
const files = import.meta.glob("/src/pages/**/*", { query: "?raw", import: "default", eager: true });

// Astro makes no route of a file or folder whose name starts with an underscore.
const routeFiles = Object.entries(files).filter(([file]) => !file.includes("/_"));

/** "/src/pages/shifts/index.astro" is the route "/shifts". */
function patternOf(file: string): string {
  const path = file.replace(/^\/src\/pages/, "").replace(/\.[^./]+$/, "");
  return path.replace(/\/index$/, "") || "/";
}

const METHOD_EXPORT = /^export const (GET|POST|PUT|PATCH|DELETE|ALL)\b/;
const PRERENDER_EXPORT = /^export const prerender\b/;

const exportLines = (source: string): string[] =>
  source
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^export\b/.test(line));

const endpoints = routeFiles.filter(([file]) => file.endsWith(".ts"));

const sorted = (values: Iterable<string>): string[] => [...values].sort();

describe("the declared routes and the files of src/pages", () => {
  // A route of another kind (Markdown, JavaScript) would need its own way of reading the methods.
  it("has pages and endpoints only", () => {
    expect(routeFiles.map(([file]) => file).filter((file) => !/\.(astro|ts)$/.test(file))).toStrictEqual([]);
  });

  it("declares every route there is, and no route there is not", () => {
    const found = routeFiles.map(([file]) => patternOf(file));
    const declared = Object.keys(ROUTE_ACCESS);

    expect({
      withoutDeclaration: sorted(found.filter((pattern) => !declared.includes(pattern))),
      withoutFile: sorted(declared.filter((pattern) => !found.includes(pattern))),
    }).toStrictEqual({ withoutDeclaration: [], withoutFile: [] });
  });

  // The methods are read from the source, so an export in another form would be missed: it fails instead.
  it("finds no export of an endpoint but its methods and prerender", () => {
    const others = endpoints.flatMap(([file, source]) =>
      exportLines(source)
        .filter((line) => !METHOD_EXPORT.test(line) && !PRERENDER_EXPORT.test(line))
        .map((line) => `${file}: ${line}`),
    );

    expect(others).toStrictEqual([]);
  });

  it("declares the methods of every endpoint, and GET for every page", () => {
    const found = routeFiles.map(([file, source]): [string, string[]] => [
      patternOf(file),
      file.endsWith(".ts")
        ? sorted(exportLines(source).flatMap((line) => METHOD_EXPORT.exec(line)?.[1] ?? []))
        : ["GET"],
    ]);
    const declared = found.map(([pattern]): [string, string[]] => [
      pattern,
      // An undeclared route fails this test too, with its name, and not with a TypeError.
      sorted(Object.hasOwn(ROUTE_ACCESS, pattern) ? Object.keys(ROUTE_ACCESS[pattern].methods) : []),
    ]);

    expect(Object.fromEntries(found)).toStrictEqual(Object.fromEntries(declared));
  });
});

/** The decision of the gate for one address, as the middleware asks for it. */
function decide(path: string, actor: Actor): AccessDecision {
  return decideAccess({
    pathname: requestPathname(`http://localhost${path}`),
    signedIn: actor !== "anonymous",
    role: actor === "employee" || actor === "planner" ? actor : null,
  });
}

function expected(layer: Layer, actor: Actor): AccessDecision {
  if (LAYER_ALLOWS[layer][actor]) {
    return { allowed: true };
  }
  return { allowed: false, reason: actor === "anonymous" ? "unauthenticated" : "forbidden" };
}

/** What each actor gets for the path, beside what the layer gives them. */
function expectLayer(path: string, layer: Layer) {
  const outcomes = (of: (actor: Actor) => AccessDecision) =>
    Object.fromEntries(ACTORS.map((actor) => [actor, of(actor)]));

  expect(outcomes((actor) => decide(path, actor))).toStrictEqual(outcomes((actor) => expected(layer, actor)));
}

describe("the gate and the declared routes", () => {
  const routes = Object.entries(ROUTE_ACCESS).map(([pattern, { layer }]) => ({ pattern, layer }));

  it.each(routes)("$pattern is $layer", ({ pattern, layer }) => {
    expectLayer(samplePath(pattern), layer);
  });

  const crafted = routes
    .filter(({ pattern }) => hasParameter(pattern))
    .flatMap(({ pattern }) => CRAFTED_SEGMENTS.map((segment) => samplePath(pattern, segment)));

  it.each(crafted)("%s stays the planner's", (path) => {
    expectLayer(path, "planner");
  });

  it.each(["/some/unlisted/page", "/api/unlisted", "/_image", "/_server-islands/Example"])(
    "%s, which is no declared route, stays the planner's",
    (path) => {
      expectLayer(path, "planner");
    },
  );
});
