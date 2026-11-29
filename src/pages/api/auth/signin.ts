import type { APIRoute } from "astro";
import { homePath, parseRole } from "@/lib/services/access";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const email = form.get("email") as string;
  const password = form.get("password") as string;

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent("Supabase is not configured")}`);
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent(error.message)}`);
  }

  // The role of the account that has just signed in: the locals still describe the session this request came with. As in
  // the middleware, only app_metadata may grant a role.
  return context.redirect(homePath(parseRole(data.user.app_metadata.role), "/"));
};
