import { describe, expect, it } from "vitest";
import {
  classifySaveResponse,
  formatClickError,
  hasUncertainError,
  withClickError,
  withoutClickErrors,
  type ClickError,
} from "@/lib/services/save-outcome";

const refused = (key: string, message = "Odmowa."): ClickError => ({
  key,
  name: `wpis ${key}`,
  message,
  uncertain: false,
});
const unknown = (key: string): ClickError => ({ key, name: `wpis ${key}`, message: "Nie wiadomo.", uncertain: true });

describe("classifySaveResponse", () => {
  it("counts only 200 as saved", () => {
    expect(classifySaveResponse(200, null)).toBe("saved");
  });

  it.each([201, 400, 401, 403, 404, 409, 415, 422, 429, 499])("takes %i for a refusal", (status) => {
    expect(classifySaveResponse(status, null)).toBe("refused");
  });

  it.each(["not_configured", "rules_unavailable"])("takes 503 %s for a refusal", (code) => {
    expect(classifySaveResponse(503, code)).toBe("refused");
  });

  it.each([null, undefined, "failed", 503])("does not know what a 503 with the code %s did", (code) => {
    expect(classifySaveResponse(503, code)).toBe("unknown");
  });

  it.each([500, 502, 504, 599])("does not know what %i did", (status) => {
    expect(classifySaveResponse(status, "failed")).toBe("unknown");
  });

  it("does not read a refusal out of the code of another status", () => {
    expect(classifySaveResponse(500, "not_configured")).toBe("unknown");
  });
});

describe("withClickError", () => {
  it("adds the error of another entry at the end", () => {
    expect(withClickError([refused("a")], refused("b"))).toEqual([refused("a"), refused("b")]);
  });

  it("replaces the error of the same entry where it stood", () => {
    expect(withClickError([refused("a"), refused("b")], refused("a", "Inna."))).toEqual([
      refused("a", "Inna."),
      refused("b"),
    ]);
  });

  it("lets an uncertain result replace a refusal", () => {
    expect(withClickError([refused("a")], unknown("a"))).toEqual([unknown("a")]);
  });

  it("keeps an uncertain result when a later try is refused, and takes its reason", () => {
    expect(withClickError([unknown("a")], refused("a"))).toEqual([{ ...unknown("a"), refusal: "Odmowa." }]);
  });

  it("keeps only the reason of the latest try", () => {
    const first = withClickError([unknown("a")], refused("a"));
    expect(withClickError(first, refused("a", "Inna."))).toEqual([{ ...unknown("a"), refusal: "Inna." }]);
  });

  it("drops the reason when a later try has an unknown result again", () => {
    const refusedLater = withClickError([unknown("a")], refused("a"));
    expect(withClickError(refusedLater, unknown("a"))).toEqual([unknown("a")]);
  });
});

describe("formatClickError", () => {
  it("names the entry and what is known about it", () => {
    expect(formatClickError(unknown("a"))).toBe("wpis a: Nie wiadomo.");
  });

  it("adds why the latest try was refused", () => {
    expect(formatClickError({ ...unknown("a"), refusal: "Odmowa." })).toBe(
      "wpis a: Nie wiadomo. Ostatnia próba: Odmowa.",
    );
  });
});

describe("withoutClickErrors", () => {
  it("settles only the entries it is given", () => {
    expect(withoutClickErrors([refused("a"), unknown("b"), refused("c")], ["a"])).toEqual([unknown("b"), refused("c")]);
    expect(withoutClickErrors([refused("a"), unknown("b"), refused("c")], ["a", "c"])).toEqual([unknown("b")]);
  });

  it("returns the same list when there is nothing to take off", () => {
    const errors = [refused("a")];
    expect(withoutClickErrors(errors, ["b"])).toBe(errors);
  });
});

describe("hasUncertainError", () => {
  it("is false for refusals only", () => {
    expect(hasUncertainError([])).toBe(false);
    expect(hasUncertainError([refused("a"), refused("b")])).toBe(false);
  });

  it("goes away with the last uncertain entry", () => {
    const errors = [unknown("a"), refused("b"), unknown("c")];
    expect(hasUncertainError(withoutClickErrors(errors, ["a"]))).toBe(true);
    expect(hasUncertainError(withoutClickErrors(errors, ["a", "c"]))).toBe(false);
  });
});
