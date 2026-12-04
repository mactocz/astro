import { describe, expect, it } from "vitest";
import {
  emailToRemember,
  SIGN_IN_EMAIL_COOKIE,
  SIGN_IN_EMAIL_MAX_AGE,
  signInErrorCode,
  signInErrorMessage,
  validateSignIn,
} from "@/lib/services/sign-in";

describe("signInErrorCode", () => {
  it.each<[string, { code?: string; status?: number }, string]>([
    ["wrong credentials", { code: "invalid_credentials", status: 400 }, "invalid_credentials"],
    ["too many requests by status", { status: 429 }, "rate_limited"],
    ["too many requests by code", { code: "over_request_rate_limit" }, "rate_limited"],
    ["an unconfirmed address", { code: "email_not_confirmed", status: 400 }, "failed"],
    ["a server error", { code: "unexpected_failure", status: 500 }, "failed"],
    ["an error with nothing to tell it by", {}, "failed"],
  ])("answers %s", (_label, error, code) => {
    expect(signInErrorCode(error)).toBe(code);
  });
});

describe("signInErrorMessage", () => {
  it.each([
    ["invalid_credentials", "Nieprawidłowy e-mail lub hasło."],
    ["rate_limited", "Za dużo prób logowania. Spróbuj ponownie za kilka minut."],
    ["not_configured", "Logowanie jest wyłączone: brak konfiguracji."],
    ["failed", "Nie udało się zalogować. Spróbuj ponownie."],
  ])("has the message of %s", (code, message) => {
    expect(signInErrorMessage(code)).toBe(message);
  });

  // What a link could carry: none of it may reach the page.
  it.each([
    null,
    "",
    "Invalid login credentials",
    "Konto zablokowane. Zadzwoń pod 000 000 000.",
    "INVALID_CREDENTIALS",
    " failed",
    "__proto__",
    "constructor",
    "toString",
  ])("shows nothing for %j", (value) => {
    expect(signInErrorMessage(value)).toBeNull();
  });
});

describe("emailToRemember", () => {
  const longest = `${"a".repeat(242)}@example.com`;

  it("keeps an address, without the spaces around it", () => {
    expect(emailToRemember("  anna@example.com ")).toBe("anna@example.com");
  });

  it("keeps an address of 254 characters and not a longer one", () => {
    expect(longest).toHaveLength(254);
    expect(emailToRemember(longest)).toBe(longest);
    expect(emailToRemember(`a${longest}`)).toBeNull();
  });

  it.each<[string, unknown]>([
    ["nothing", undefined],
    ["null", null],
    ["a number", 5],
    ["a file of a form", new File([], "anna@example.com")],
    ["an empty text", ""],
    // What Astro writes into a cookie it deletes.
    ["the word of a deleted cookie", "deleted"],
    ["a text without an at sign", "anna.example.com"],
    ["a text with a space inside", "anna @example.com"],
    ["an address without a dot after the at sign", "anna@example"],
  ])("answers null for %s", (_label, value) => {
    expect(emailToRemember(value)).toBeNull();
  });
});

describe("validateSignIn", () => {
  it("accepts an address with a password", () => {
    expect(validateSignIn("anna@example.com", "x")).toStrictEqual({});
  });

  it("asks for both fields", () => {
    expect(validateSignIn("   ", "")).toStrictEqual({ email: "Podaj adres e-mail.", password: "Podaj hasło." });
  });

  it("asks for a real address", () => {
    expect(validateSignIn("anna@", "x")).toStrictEqual({ email: "Podaj poprawny adres e-mail." });
  });
});

describe("the cookie of the e-mail", () => {
  it("is short-lived", () => {
    expect(SIGN_IN_EMAIL_COOKIE).toBe("signin_email");
    expect(SIGN_IN_EMAIL_MAX_AGE).toBe(60);
  });
});
