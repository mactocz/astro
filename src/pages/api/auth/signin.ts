import type { APIRoute } from "astro";
import { homePath, parseRole, SIGN_IN_PATH } from "@/lib/services/access";
import {
  emailToRemember,
  SIGN_IN_EMAIL_COOKIE,
  SIGN_IN_EMAIL_MAX_AGE,
  signInErrorCode,
  type SignInErrorCode,
} from "@/lib/services/sign-in";
import { createClient } from "@/lib/supabase";

// A field that is missing, or sent as a file, counts as left empty, and Auth refuses it: an empty e-mail comes back as
// `failed`.
const textField = (form: FormData | null, name: string) => {
  const value = form?.get(name);
  return typeof value === "string" ? value : "";
};

export const POST: APIRoute = async (context) => {
  // A body that is no form at all is one more failed attempt, not an error of the server.
  const form = await context.request.formData().catch(() => null);
  const email = textField(form, "email");
  const password = textField(form, "password");

  // Back to the form with a code, never a text, and the e-mail for that one view (see `sign-in.ts`).
  const retry = (code: SignInErrorCode) => {
    const remembered = emailToRemember(email);
    if (remembered !== null) {
      context.cookies.set(SIGN_IN_EMAIL_COOKIE, remembered, {
        httpOnly: true,
        sameSite: "strict",
        path: SIGN_IN_PATH,
        maxAge: SIGN_IN_EMAIL_MAX_AGE,
        // Local development and the preview are served over plain http.
        secure: context.url.protocol === "https:",
      });
    }
    return context.redirect(`${SIGN_IN_PATH}?error=${code}`);
  };

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return retry("not_configured");
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    const code = signInErrorCode(error);
    // The page only gets a code, so the cause stays in the log.
    // Status and code only: never the e-mail or a message.
    if (code !== "invalid_credentials") {
      // eslint-disable-next-line no-console -- the only trace of an Auth failure, visible in `wrangler tail`
      console.error(`signin failed: ${error.status ?? "no status"} ${error.code ?? "no code"}`);
    }
    return retry(code);
  }

  // The role of the account that has just signed in: the locals still describe the session this request came with. As in
  // the middleware, only app_metadata may grant a role.
  return context.redirect(homePath(parseRole(data.user.app_metadata.role), "/"));
};
