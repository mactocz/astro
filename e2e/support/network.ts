import type { Page } from "@playwright/test";

/**
 * "Saved, but the answer was lost": the next request of `method` to `path` is carried out by the server and then fails in
 * the browser, as with a dropped connection. `route.fetch()` sends the request, with its headers and cookies, and
 * `route.abort()` after it still rejects the `fetch` of the page. `serverStatus` resolves with what the server answered,
 * once the page has been told that the request failed.
 */
export async function loseNextResponse(
  page: Page,
  path: string,
  method: "POST" | "DELETE",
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
      await route.abort("failed");
      report(response.status());
    },
  );
  return { serverStatus };
}
