// What the sign-in route, page and form share. A failed attempt comes back to the page with a code in the address, never
// with a text: a link must not be able to put words into the app's mouth. The e-mail comes back outside the address, in a
// cookie of one use, so that it is not kept in a history or a log.

/** The cookie that carries the e-mail of a failed attempt back to the form. */
export const SIGN_IN_EMAIL_COOKIE = "signin_email";
/** How long that cookie lives, in seconds, when the page is never opened to read it. */
export const SIGN_IN_EMAIL_MAX_AGE = 60;

const MESSAGES = {
  invalid_credentials: "Nieprawidłowy e-mail lub hasło.",
  rate_limited: "Za dużo prób logowania. Spróbuj ponownie za kilka minut.",
  not_configured: "Logowanie jest wyłączone: brak konfiguracji.",
  failed: "Nie udało się zalogować. Spróbuj ponownie.",
} as const;

export type SignInErrorCode = keyof typeof MESSAGES;

export type SignInFieldErrors = Partial<Record<"email" | "password", string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The longest address that can be delivered to (RFC 5321); it also keeps the cookie small.
const EMAIL_MAX_LENGTH = 254;

/** The code for an error of Auth. Anything that is not told apart on purpose is `failed`. */
export function signInErrorCode(error: { code?: string; status?: number }): SignInErrorCode {
  if (error.code === "invalid_credentials") {
    return "invalid_credentials";
  }
  return error.status === 429 || error.code === "over_request_rate_limit" ? "rate_limited" : "failed";
}

/** The message for the `error` parameter of the address; null for anything but one of the codes, so nothing is shown. */
export function signInErrorMessage(value: string | null): string | null {
  // `hasOwn`, so that an inherited key such as __proto__ is not taken for a code.
  return value !== null && Object.hasOwn(MESSAGES, value) ? MESSAGES[value as SignInErrorCode] : null;
}

/**
 * The e-mail to bring back to the form, or null when the value is not an address. The route asks it before it writes the
 * cookie and the page again about what it reads, since a cookie holds whatever the browser sends.
 */
export function emailToRemember(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const email = value.trim();
  return email.length <= EMAIL_MAX_LENGTH && EMAIL.test(email) ? email : null;
}

/** The checks of the form before it is sent; Auth is the judge of the credentials themselves. */
export function validateSignIn(email: string, password: string): SignInFieldErrors {
  const errors: SignInFieldErrors = {};
  if (!email.trim()) {
    errors.email = "Podaj adres e-mail.";
  } else if (!EMAIL.test(email)) {
    errors.email = "Podaj poprawny adres e-mail.";
  }
  if (!password) {
    errors.password = "Podaj hasło.";
  }
  return errors;
}
