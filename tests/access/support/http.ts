import { connect } from "node:net";
import type { ProbeRequest } from "@/lib/testing/access-routes";
import { BASE_URL, PORT } from "./server";

// Requests to the app under test, as a browser of one actor would send them. A redirect is never followed.

export interface Answer {
  status: number;
  location: string | null;
  contentType: string;
  body: string;
}

type Call = Pick<ProbeRequest, "json" | "form"> & { method: string; cookie?: string };

function encodeBody({ json, form }: Call): { contentType?: string; body?: string } {
  if (json !== undefined) {
    return { contentType: "application/json", body: JSON.stringify(json) };
  }
  if (form !== undefined) {
    return { contentType: "application/x-www-form-urlencoded", body: new URLSearchParams(form).toString() };
  }
  return {};
}

// The path is joined as text on purpose: `new URL(path, base)` would rewrite a crafted address.
export async function send(path: string, call: Call): Promise<Answer> {
  const { contentType, body } = encodeBody(call);
  const response = await fetch(`${BASE_URL}${path}`, {
    method: call.method,
    redirect: "manual",
    headers: {
      // Without it Astro answers 403 to a write before the gate runs, and the request would prove nothing.
      Origin: BASE_URL,
      ...(call.cookie ? { Cookie: call.cookie } : {}),
      ...(contentType ? { "Content-Type": contentType } : {}),
    },
    body,
  });
  return {
    status: response.status,
    location: response.headers.get("location"),
    contentType: response.headers.get("content-type") ?? "",
    body: await response.text(),
  };
}

/**
 * A GET whose target is written exactly as given. `fetch` parses the address first and rewrites a backslash and a dot
 * segment (`..`, `%2e%2e`), so those forms reach the server only through a socket. The answer is read to the end of the
 * connection; a body in chunks keeps its framing, which is good enough to look for a text in it.
 */
export function sendRaw(target: string, cookie = ""): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: "localhost", port: PORT });
    const chunks: Buffer[] = [];
    socket.setTimeout(10_000, () => {
      socket.destroy(new Error(`no answer to the raw request ${target}`));
    });
    socket.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    socket.once("error", reject);
    socket.once("close", () => {
      const received = Buffer.concat(chunks).toString("utf8");
      const [head = "", ...body] = received.split("\r\n\r\n");
      const [statusLine = "", ...headerLines] = head.split("\r\n");
      const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(statusLine)?.[1]);
      if (Number.isNaN(status)) {
        reject(new Error(`no HTTP answer to the raw request ${target}:\n${received}`));
        return;
      }
      const header = (name: string) =>
        headerLines
          .find((line) => line.toLowerCase().startsWith(`${name}:`))
          ?.slice(name.length + 1)
          .trim() ?? null;
      resolve({
        status,
        location: header("location"),
        contentType: header("content-type") ?? "",
        body: body.join("\r\n\r\n"),
      });
    });
    const headers = [`Host: localhost:${String(PORT)}`, "Connection: close", ...(cookie ? [`Cookie: ${cookie}`] : [])];
    socket.write(`GET ${target} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n`);
  });
}

/** Signs in through the app and gives the Cookie header of the session. `home` is where the app has to send it. */
export async function signIn(account: { email: string; password: string }, home: string): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/auth/signin`, {
    method: "POST",
    redirect: "manual",
    headers: { Origin: BASE_URL },
    body: new URLSearchParams({ email: account.email, password: account.password }),
  });
  await response.text();
  const location = response.headers.get("location");
  const cookie = response.headers
    .getSetCookie()
    .filter((raw) => !/;\s*max-age=0\b/i.test(raw))
    .map((raw) => raw.split(";")[0])
    .join("; ");
  if (response.status !== 302 || location !== home || cookie === "") {
    throw new Error(
      `signing in ${account.email}: expected 302 to ${home} with a session, got ${response.status} to ${location ?? "nowhere"}`,
    );
  }
  return cookie;
}
