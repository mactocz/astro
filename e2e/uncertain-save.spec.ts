import { expect, test, type Page, type Route } from "@playwright/test";
import { createDraft, readAssignments, readStatus, type Draft } from "./support/database";
import { cutOffCheck, failNextResponse, loseNextResponse } from "./support/network";
import {
  approvePath,
  assignmentsPath,
  assignPath,
  clickAndSave,
  entryButton,
  expectReload,
  openAssignmentPage,
} from "./support/page";

// A save whose result nobody knows: the answer is lost, or the server answers 500 after it has written. The page then
// shows what the database holds: it loads itself again or, when it cannot, says that it does not know.

const UNKNOWN_CLICK = "Nie wiadomo, czy przypisanie się zapisało.";
const UNKNOWN_APPROVAL = "Nie wiadomo, czy grafik został zatwierdzony.";
const UNKNOWN_REASON = "Nie wiadomo, czy ostatni zapis się powiódł. Odśwież stronę albo kliknij ten wpis ponownie.";

function sections(page: Page) {
  const approval = page.getByRole("region", { name: "Zatwierdzanie" });
  const generation = page.getByRole("region", { name: "Generowanie" });
  return {
    approval,
    generation,
    approve: approval.getByRole("button", { name: "Zatwierdź grafik" }),
    generate: generation.getByRole("button", { name: "Wygeneruj", exact: true }),
  };
}

async function approveSchedule(page: Page): Promise<void> {
  const { approval, approve } = sections(page);
  await approve.click();
  await approval.getByRole("button", { name: "Zatwierdź", exact: true }).click();
}

async function openDraft(page: Page, testName: string): Promise<Draft> {
  const draft = await createDraft(testName);
  await openAssignmentPage(page, draft);
  return draft;
}

test("an added assignment whose answer is lost is there after the page loads itself again", async ({ page }) => {
  const draft = await openDraft(page, "lost-post");
  const entry = entryButton(page, draft, draft.people[0], "01.03");
  const { serverStatus } = await loseNextResponse(page, assignmentsPath(draft), "POST");

  await expectReload(page, () => entry.click());

  expect(await serverStatus).toBe(200);
  await expect(entry).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await readAssignments(draft)).toEqual(["0 A manual"]);
});

test("a removed assignment whose answer is lost is gone after the page loads itself again", async ({ page }) => {
  const draft = await openDraft(page, "lost-delete");
  const entry = entryButton(page, draft, draft.people[0], "01.03");
  await clickAndSave(entry, draft);
  const { serverStatus } = await loseNextResponse(page, assignmentsPath(draft), "DELETE");

  await expectReload(page, () => entry.click());

  expect(await serverStatus).toBe(200);
  await expect(entry).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await readAssignments(draft)).toEqual([]);
});

test("a 500 after the write is treated as a lost answer", async ({ page }) => {
  const draft = await openDraft(page, "failed-post");
  const entry = entryButton(page, draft, draft.people[0], "01.03");
  const { serverStatus } = await failNextResponse(page, assignmentsPath(draft), "POST");

  await expectReload(page, () => entry.click());

  expect(await serverStatus).toBe(200);
  await expect(entry).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await readAssignments(draft)).toEqual(["0 A manual"]);
});

test("the page is not loaded again while another save is on its way", async ({ page }) => {
  const draft = await openDraft(page, "waits");
  const [a, b] = draft.people;
  const first = entryButton(page, draft, a, "01.03");
  const second = entryButton(page, draft, b, "01.03");
  const { serverStatus } = await loseNextResponse(page, assignmentsPath(draft), "POST");
  // Registered last, so it is asked first: the save of the second person waits for the test.
  const held: Route[] = [];
  await page.route(
    (url) => url.pathname === assignmentsPath(draft),
    async (route) => {
      if ((route.request().postDataJSON() as { employeeId: string }).employeeId === b.id) {
        held.push(route);
        return;
      }
      await route.fallback();
    },
  );

  await second.click();
  await expect.poll(() => held.length).toBe(1);
  let loads = 0;
  page.on("load", () => loads++);
  await first.click();
  expect(await serverStatus).toBe(200);

  // The result of the first click is unknown, but loading the page now would cut off the second one.
  await expect(first).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("status").getByText("Sprawdzam, czy zapis się udał…")).toBeVisible();
  // Nothing to wait for: the test is that no load comes.
  await page.waitForTimeout(1_000);
  expect(loads).toBe(0);
  await expect(second).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("alert")).toHaveCount(0);

  await expectReload(page, () => held[0].continue());

  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  expect(await readAssignments(draft)).toEqual(["0 A manual", "0 B manual"]);
});

test("with the page out of reach the grid says that it does not know, until the entry is saved", async ({ page }) => {
  const draft = await openDraft(page, "unreachable");
  const { approval, generation, approve, generate } = sections(page);
  const entry = entryButton(page, draft, draft.people[0], "01.03");
  const label = await entry.getAttribute("aria-label");
  const reload = page.getByRole("button", { name: "Odśwież stronę" });

  const restore = await cutOffCheck(page, assignPath(draft));
  const { serverStatus } = await loseNextResponse(page, assignmentsPath(draft), "POST");
  await entry.click();
  expect(await serverStatus).toBe(200);

  await expect(page.getByRole("alert")).toHaveText(`${label}: ${UNKNOWN_CLICK}`);
  await expect(reload).toHaveCount(1);
  await expect(entry).toBeFocused();
  await expect(approve).toBeDisabled();
  await expect(generate).toBeDisabled();
  await expect(approval.getByText(UNKNOWN_REASON)).toBeVisible();
  await expect(generation.getByText(UNKNOWN_REASON)).toBeVisible();
  // The click is taken back on the screen, while the database holds it.
  await expect(entry).toHaveAttribute("aria-pressed", "false");
  expect(await readAssignments(draft)).toEqual(["0 A manual"]);

  await restore();
  await clickAndSave(entry, draft);

  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(reload).toHaveCount(0);
  await expect(approve).toBeEnabled();
  await expect(generate).toBeEnabled();
  await expect(entry).toHaveAttribute("aria-pressed", "true");
  expect(await readAssignments(draft)).toEqual(["0 A manual"]);
});

test("an approval whose answer is lost: the page loads again and shows the approved schedule", async ({ page }) => {
  const draft = await openDraft(page, "lost-approval");
  const { serverStatus } = await loseNextResponse(page, approvePath(draft), "POST");

  await expectReload(page, () => approveSchedule(page));

  expect(await serverStatus).toBe(200);
  await expect(page.getByText(/Grafik zatwierdzony \d{2}\.\d{2}\.\d{4}/)).toBeVisible();
  expect(await readStatus(draft)).toBe("approved");
});

test("an approval whose answer is lost with the page out of reach claims nothing", async ({ page }) => {
  const draft = await openDraft(page, "unreachable-approval");
  const { approval, generation, approve, generate } = sections(page);

  await cutOffCheck(page, assignPath(draft));
  const { serverStatus } = await loseNextResponse(page, approvePath(draft), "POST");
  await approveSchedule(page);
  expect(await serverStatus).toBe(200);

  await expect(approval.getByRole("alert")).toHaveText(UNKNOWN_APPROVAL);
  await expect(approval.getByRole("button", { name: "Odśwież stronę" })).toBeVisible();
  await expect(approve).toBeDisabled();
  await expect(generate).toBeDisabled();
  await expect(approval.getByText("Odśwież stronę, zanim spróbujesz zatwierdzić ponownie.")).toBeVisible();
  await expect(generation.getByText("Odśwież stronę, zanim spróbujesz ponownie.")).toBeVisible();
  await expect(page.getByText(/Spróbuj ponownie/)).toHaveCount(0);
  expect(await readStatus(draft)).toBe("approved");
});
