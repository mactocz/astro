// A stand-in for a database that fails, to see the error page of the app without touching any data. It listens on
// 127.0.0.1 only, hands /auth/v1/* on to a local Supabase (so signing in and the session keep working) and answers every
// /rest/v1/* with 500. Anything else gets 404. It prints the method, the path without its query and the status, never a
// header or a body. Zero dependencies on purpose.
//
// TARGET is the local Supabase (default http://127.0.0.1:54321; any host other than 127.0.0.1 or localhost is refused),
// PORT is the port of the proxy (default 54399).
//
// Procedure:
//   1. npm run build
//   2. In dist/server/.dev.vars (the copy the preview reads, not the .dev.vars of the project) keep the SUPABASE_URL line
//      and change it to SUPABASE_URL=http://127.0.0.1:54399
//   3. node scripts/failing-supabase-proxy.mjs
//   4. In a second terminal: npm run preview. Sign in and open a page that reads data, for example /employees.
//   5. Stop both and put the old line back in dist/server/.dev.vars (or run npm run build again). Until then the preview
//      and the smoke test see a failing database.

import { createServer, request as httpRequest } from "node:http";

const PORT = Number(process.env.PORT ?? 54399);

function abort(message) {
  console.error(`failing-supabase-proxy: ${message}`);
  process.exit(1);
}

function localTarget() {
  let url;
  try {
    url = new URL(process.env.TARGET ?? "http://127.0.0.1:54321");
  } catch {
    abort("TARGET is not a valid URL");
  }
  if (url.protocol !== "http:" || (url.hostname !== "127.0.0.1" && url.hostname !== "localhost")) {
    abort("refusing to run: TARGET must be an http URL of 127.0.0.1 or localhost");
  }
  return url;
}

const target = localTarget();

const server = createServer((incoming, outgoing) => {
  const path = incoming.url.split("?")[0];
  const answered = (status) => console.log(`${incoming.method} ${path} -> ${status}`);

  if (!path.startsWith("/auth/v1/")) {
    incoming.resume();
    const status = path.startsWith("/rest/v1/") ? 500 : 404;
    outgoing.writeHead(status, { "content-type": "application/json" });
    outgoing.end(JSON.stringify({ message: "failing-supabase-proxy" }));
    answered(status);
    return;
  }

  // Host and port come from the target alone: nothing in the request can send it elsewhere.
  const upstream = httpRequest(
    {
      host: target.hostname,
      port: target.port,
      method: incoming.method,
      path: incoming.url,
      headers: { ...incoming.headers, host: target.host },
    },
    (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
      answered(response.statusCode);
    },
  );
  upstream.on("error", () => {
    // Once the headers are out, only closing the connection can still say that something broke.
    if (outgoing.headersSent) {
      outgoing.destroy();
      return;
    }
    outgoing.writeHead(502);
    outgoing.end();
    answered(502);
  });
  // A client that goes away before the answer is whole takes the request to the target with it.
  outgoing.on("close", () => {
    if (!outgoing.writableFinished) upstream.destroy();
  });
  incoming.pipe(upstream);
});

server.on("error", (error) => abort(`cannot listen on port ${PORT} (${error.code ?? "unknown error"})`));
server.listen(PORT, "127.0.0.1", () => {
  console.log(`failing-supabase-proxy: http://127.0.0.1:${PORT} -> ${target.origin} (auth only, /rest/v1/* is 500)`);
});
