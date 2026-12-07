import { expect, test as setup } from "@playwright/test";
import { createPlanner } from "./support/database";
import { waitForIslands } from "./support/page";
import { STORAGE_STATE, writeRun } from "./support/run";

// One sign-in for the whole run, through the app. It also proves that the app under test reads the same local stack as
// the tests do: the account was made a moment ago and exists nowhere else, and without it no test starts.
setup("sign in as a new planner", async ({ page }) => {
  const run = await createPlanner(Date.now());
  await writeRun(run);

  await page.goto("/auth/signin");
  await waitForIslands(page);
  await page.getByLabel("E-mail").fill(run.email);
  await page.getByLabel("Hasło", { exact: true }).fill(run.password);
  await page.getByRole("button", { name: "Zaloguj się" }).click();
  await expect(page).toHaveURL(/\/planner$/);

  await page.context().storageState({ path: STORAGE_STATE });
});
