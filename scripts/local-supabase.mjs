// The guard of the browser tests (scripts/e2e-server.mjs and e2e/support/): they run the app against a database and write
// to it with the service-role key, so only a Supabase on this machine will do. The same rule as in smoke.mjs.

/**
 * The values of `names` from `env`. Throws when one is missing, or when the host of SUPABASE_URL is not 127.0.0.1 or
 * localhost. No message holds a value of a key.
 *
 * @template {string} Name
 * @param {Record<string, string | undefined>} env
 * @param {readonly Name[]} names SUPABASE_URL has to be one of them
 * @returns {Record<Name, string>}
 */
export function readLocalSupabaseEnv(env, names) {
  const missing = names.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`missing environment variable(s): ${missing.join(", ")}`);
  }
  let url;
  try {
    url = new URL(env.SUPABASE_URL ?? "");
  } catch {
    throw new Error("SUPABASE_URL is not a valid URL");
  }
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(`refusing to run: SUPABASE_URL host must be 127.0.0.1 or localhost (got ${url.hostname})`);
  }
  return /** @type {Record<Name, string>} */ (Object.fromEntries(names.map((name) => [name, env[name]])));
}
