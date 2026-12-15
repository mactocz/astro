import { expect, test, type Locator } from "@playwright/test";
import { createDraft, readAssignments, readStatus } from "./support/database";
import { clickAndSave, entryButton, openAssignmentPage, waitForIslands } from "./support/page";

// A second tab changes the schedule. The first one still shows the old state, so what it does with the whole schedule
// (approving it, storing a generated proposal) is refused: the planner never approves what they do not see.

const CHANGED = "Dane grafiku zmieniły się od otwarcia strony. Sprawdź grafik i spróbuj ponownie.";

async function expectRefusal(section: Locator): Promise<void> {
  await expect(section.getByRole("alert")).toHaveText(CHANGED);
  await expect(section.getByRole("button", { name: "Odśwież stronę" })).toBeVisible();
}

test("approval and generation from an out-of-date tab are refused", async ({ page, context }) => {
  const draft = await createDraft("second-tab");
  const [a, b] = draft.people;
  await openAssignmentPage(page, draft);
  const other = await context.newPage();
  await openAssignmentPage(other, draft);

  await clickAndSave(entryButton(other, draft, a, "01.03"), draft);
  expect(await readAssignments(draft)).toEqual(["0 A manual"]);
  await expect(entryButton(page, draft, a, "01.03")).toHaveAttribute("aria-pressed", "false");

  const approval = page.getByRole("region", { name: "Zatwierdzanie" });
  await approval.getByRole("button", { name: "Zatwierdź grafik" }).click();
  await approval.getByRole("button", { name: "Zatwierdź", exact: true }).click();
  await expectRefusal(approval);
  expect(await readStatus(draft)).toBe("approved");

  const reloaded = page.waitForEvent("load");
  await approval.getByRole("button", { name: "Odśwież stronę" }).click();
  await reloaded;
  await waitForIslands(page);
  await expect(entryButton(page, draft, a, "01.03")).toHaveAttribute("aria-pressed", "true");

  await clickAndSave(entryButton(other, draft, b, "01.03"), draft);

  const generation = page.getByRole("region", { name: "Generowanie" });
  await generation.getByRole("button", { name: "Wygeneruj" }).click();
  await expectRefusal(generation);
  expect(await readAssignments(draft)).toEqual(["0 A manual", "0 B manual"]);
});
