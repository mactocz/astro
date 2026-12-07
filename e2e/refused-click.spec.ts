import { expect, test, type Route } from "@playwright/test";
import { createDraft, readAssignments } from "./support/database";
import { assignmentsPath, clickAndSave, entryButton, openAssignmentPage } from "./support/page";

// Two clicks are on their way at once and only the first one is refused. What the planner is told about it must not go
// away with the success of the other.

const REFUSAL = "Ta zmiana nie obowiązuje już tego dnia albo osoba nie należy do grafiku. Odśwież stronę.";

test("a refused click stays reported, by name, when another click succeeds", async ({ page }) => {
  const draft = await createDraft("two-clicks");
  const [a, b] = draft.people;
  await openAssignmentPage(page, draft);
  const first = entryButton(page, draft, a, "01.03");
  const second = entryButton(page, draft, b, "01.03");
  const label = await first.getAttribute("aria-label");

  // The first two saves wait for the test; a later one goes through.
  const held: Route[] = [];
  await page.route(
    (url) => url.pathname === assignmentsPath(draft),
    async (route) => {
      if (held.length < 2) {
        held.push(route);
        return;
      }
      await route.fallback();
    },
  );
  await first.click();
  await second.click();
  await expect.poll(() => held.length).toBe(2);
  const [firstSave, secondSave] = held;
  expect(firstSave.request().postDataJSON()).toMatchObject({ employeeId: a.id });

  // Refused without reaching the server.
  await firstSave.fulfill({ status: 422, json: { error: "unknown_reference" } });
  const alert = page.getByRole("alert");
  await expect(alert).toContainText(REFUSAL);
  await secondSave.continue();
  await expect(second).not.toHaveAttribute("aria-busy");

  await expect(alert).toHaveText(`${label}: ${REFUSAL}`);
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  expect(await readAssignments(draft)).toEqual(["0 B manual"]);

  await clickAndSave(first, draft);

  await expect(alert).toHaveCount(0);
  await expect(first).toHaveAttribute("aria-pressed", "true");
  expect(await readAssignments(draft)).toEqual(["0 A manual", "0 B manual"]);
});
