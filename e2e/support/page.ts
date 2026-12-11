import { expect, type Locator, type Page } from "@playwright/test";
import type { Draft, Person } from "./database";

// The assignment page of a draft, as a test drives it.

/** The server renders the buttons before React takes them over, and a click before that does nothing. */
export async function waitForIslands(page: Page): Promise<void> {
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

export async function openAssignmentPage(page: Page, draft: Draft): Promise<void> {
  await page.goto(assignPath(draft));
  await waitForIslands(page);
}

/** Does `action` and waits until the page has loaded again by itself and its islands work. */
export async function expectReload(page: Page, action: () => Promise<void>): Promise<void> {
  const reloaded = page.waitForEvent("load", { timeout: 10_000 });
  await action();
  await reloaded;
  await waitForIslands(page);
}

/** The shift button of one person on one day, the day as "dd.mm". */
export function entryButton(page: Page, draft: Draft, person: Person, day: string): Locator {
  // The label is "<person>, <weekday> <dd.mm>, <shift> <hours>".
  const label = `^${person.name}, [^,]*${day.replace(".", "\\.")}, ${draft.shift.name} `;
  return page.getByRole("button", { name: new RegExp(label) });
}

/** Clicks a shift button and waits until the server has answered 200 to the save that the click sends. */
export async function clickAndSave(button: Locator, draft: Draft): Promise<void> {
  const answer = button
    .page()
    .waitForResponse((response) => new URL(response.url()).pathname === assignmentsPath(draft));
  await button.click();
  expect((await answer).status()).toBe(200);
}

export const assignPath = ({ scheduleId }: Draft): string => `/schedules/${scheduleId}/assign`;
export const assignmentsPath = ({ scheduleId }: Draft): string => `/api/schedules/${scheduleId}/assignments`;
export const approvePath = ({ scheduleId }: Draft): string => `/api/schedules/${scheduleId}/approve`;
