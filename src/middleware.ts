import { defineMiddleware } from "astro:middleware";
import { createClient } from "@/lib/supabase";
import {
  decideAccess,
  parseRole,
  requestPathname,
  SIGN_IN_PATH,
  signInPageRedirect,
  startPageRedirect,
} from "@/lib/services/access";

export const onRequest = defineMiddleware(async (context, next) => {
  const supabase = createClient(context.request.headers, context.cookies);
  // One client per request for pages and API routes: they query with the user's session, so RLS applies.
  context.locals.supabase = supabase;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    context.locals.user = user ?? null;
  } else {
    context.locals.user = null;
  }
  // Only app_metadata may grant a role: user_metadata is writable by the user.
  context.locals.role = parseRole(context.locals.user?.app_metadata.role);

  // The path as the request came, never `context.url.pathname` (see `requestPathname`). Astro renders the error page
  // through this middleware with the same request, so it is judged like the request that failed.
  const pathname = requestPathname(context.request.url);
  const decision = decideAccess({ pathname, signedIn: context.locals.user !== null, role: context.locals.role });
  if (decision.allowed) {
    // Someone with a session has nothing to do on the start page (with a role) or on the sign-in page (at all): straight
    // to their own part of the app, before anything of the page is rendered. Astro still adds the cookies of a refreshed
    // session.
    let target: string | null = null;
    if (pathname === "/") {
      target = startPageRedirect(context.locals.role);
    } else if (pathname === SIGN_IN_PATH || pathname === `${SIGN_IN_PATH}/`) {
      target = signInPageRedirect(context.locals.user !== null, context.locals.role);
    }
    if (target !== null) {
      return context.redirect(target);
    }
    return next();
  }

  if (pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: decision.reason }), {
      status: decision.reason === "unauthenticated" ? 401 : 403,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }

  // next(path), not context.rewrite(): a rewrite re-runs this middleware on the shared locals and calls getUser() twice.
  return next("/access-denied");
});
