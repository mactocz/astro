import { describe, expect, it } from "vitest";
import { PLANNER_SECTIONS, plannerSectionOf } from "@/lib/services/planner-sections";

describe("the sections of the planner", () => {
  it("are the four lists, in the order of the header", () => {
    expect(PLANNER_SECTIONS.map(({ href, name }) => [href, name])).toStrictEqual([
      ["/employees", "Pracownicy"],
      ["/shifts", "Zmiany"],
      ["/schedules", "Grafiki"],
      ["/absences", "Nieobecności"],
    ]);
  });
});

describe("the section of a path", () => {
  it.each(["/employees", "/shifts", "/schedules", "/absences"])("%s is the list of its section", (path) => {
    expect(plannerSectionOf(path)).toStrictEqual({ href: path, current: "page" });
  });

  it.each([
    ["/employees/new", "/employees"],
    ["/employees/6f1c1c1e-1111-4222-8333-444455556666", "/employees"],
    ["/shifts/new", "/shifts"],
    ["/schedules/6f1c1c1e-1111-4222-8333-444455556666", "/schedules"],
    ["/schedules/6f1c1c1e-1111-4222-8333-444455556666/assign", "/schedules"],
    ["/absences/not-a-uuid", "/absences"],
  ])("%s is a subpage of %s", (path, href) => {
    expect(plannerSectionOf(path)).toStrictEqual({ href, current: "true" });
  });

  it("keeps a list and a subpage with a trailing slash what they are", () => {
    expect(plannerSectionOf("/employees/")).toStrictEqual({ href: "/employees", current: "page" });
    expect(plannerSectionOf("/employees/new/")).toStrictEqual({ href: "/employees", current: "true" });
  });

  it.each([
    "/",
    "/planner",
    "/dashboard",
    "/my-schedule",
    "/my-absences",
    "/employees-x",
    "/shiftsnew",
    "/api/employees",
    "/Employees",
    "",
  ])("%s belongs to no section", (path) => {
    expect(plannerSectionOf(path)).toBeNull();
  });
});
