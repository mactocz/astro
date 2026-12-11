import type { Page, Route } from "@playwright/test";

type Method = "POST" | "DELETE";

// The next request of `method` to `path` is carried out by the server, but the page gets what `answer` does with it
// instead of the response. `route.fetch()` sends the request with its headers and cookies. `serverStatus` resolves with
// what the server answered, once the page has been given the replacement.
async function replaceNextResponse(
  page: Page,
  path: string,
  method: Method,
  answer: (route: Route) => Promise<void>,
): Promise<{ serverStatus: Promise<number> }> {
  let report: (status: number) => void;
  const serverStatus = new Promise<number>((resolve) => {
    report = resolve;
  });
  let taken = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (taken || route.request().method() !== method) {
        await route.fallback();
        return;
      }
      taken = true;
      const response = await route.fetch();
      await answer(route);
      report(response.status());
    },
  );
  return { serverStatus };
}

/**
 * "Saved, but the answer was lost": the request fails in the browser, as with a dropped connection. `route.abort()` after
 * `route.fetch()` still rejects the `fetch` of the page.
 */
export function loseNextResponse(page: Page, path: string, method: Method) {
  return replaceNextResponse(page, path, method, (route) => route.abort("failed"));
}

/** "Saved, but the server answered 500", as when the answer of the database is lost on the way to the route. */
export function failNextResponse(page: Page, path: string, method: Method) {
  return replaceNextResponse(page, path, method, (route) => route.fulfill({ status: 500, json: { error: "failed" } }));
}

/**
 * The page at `path` stops answering a `fetch`, which is how the app checks whether the server is there; a navigation
 * still gets it. Returns the function that brings it back.
 */
export async function cutOffCheck(page: Page, path: string): Promise<() => Promise<void>> {
  const matches = (url: URL) => url.pathname === path;
  const handler = async (route: Route) => {
    if (route.request().resourceType() === "fetch") {
      await route.abort("failed");
    } else {
      await route.fallback();
    }
  };
  await page.route(matches, handler);
  return () => page.unroute(matches, handler);
}
