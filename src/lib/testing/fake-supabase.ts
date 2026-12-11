// Test-only helper: a real `supabase-js` client whose `fetch` answers from what the test gives it, so that errors and counts
// are read by the library itself. Not imported from application code.
//
// The filters, the order and the limit of a query are ignored: the rows a test gives for a table are the whole answer to a
// read of it. So where it matters which rows a request is about, the test asks `queryOf` for its query string. A table,
// view or function the test says nothing about is never answered with an empty list: the request fails and so does the
// test.
//
// Two things it does not do as the database does: a failed HEAD comes with a body that has a code (the real one has no
// body), and a write without `rows` answers `data: null` also after `.select()`, where the database answers `[]`.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { onTestFinished } from "vitest";

/**
 * How a read of a table or view goes wrong. `error`: the database answers 500 (never 503 or 520, after which postgrest-js
 * reads again, with a growing wait). `cut`: the count says one row more than the answer holds, an empty one too, as when
 * the server cuts an answer off; every row given is still in the answer, so only a check of the count can tell.
 * `no_count`: the answer comes without a count, with `*` in its place, as PostgREST writes it when it counted nothing.
 */
export type ReadFault = "error" | "cut" | "no_count";

/** What a write of a table gets back. */
export interface WriteAnswer {
  /** The rows of a write made with `.select()`; without them the answer has no body. */
  rows?: readonly unknown[];
  /** The number the database counted, for a write made with `{ count: "exact" }`. */
  count?: number;
}

export interface FakeDatabase {
  /** The rows of each table or view, with the column names of the database. */
  tables?: Readonly<Partial<Record<string, readonly unknown[]>>>;
  /** What each function (`rpc`) answers. */
  functions?: Readonly<Record<string, unknown>>;
  writes?: Readonly<Partial<Record<string, WriteAnswer>>>;
  /** Reads that go wrong, by table or view. */
  faults?: Readonly<Partial<Record<string, ReadFault>>>;
}

export interface SentRequest {
  method: string;
  /** The path alone, e.g. `/rest/v1/shifts`: the query string is not kept. */
  path: string;
  /** The parsed JSON body, or undefined without one. */
  body: unknown;
}

/** The requests as "GET /rest/v1/shifts", to compare them at a glance. */
export const callsOf = (requests: readonly SentRequest[]): string[] =>
  requests.map(({ method, path }) => `${method} ${path}`);

const REST_PATH = "/rest/v1/";
const RPC_PATH = "rpc/";

const isRead = (method: string): boolean => method === "GET" || method === "HEAD";

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function readAnswer(method: string, rows: readonly unknown[], fault: ReadFault | undefined): Response {
  if (fault === "error") {
    return json(500, { code: "XX000", message: "boom", details: "", hint: "" });
  }
  const range = rows.length === 0 ? "*" : `0-${rows.length - 1}`;
  const total = rows.length + (fault === "cut" ? 1 : 0);
  const headers = {
    "content-type": "application/json",
    "content-range": `${range}/${fault === "no_count" ? "*" : total}`,
  };
  return new Response(method === "HEAD" ? null : JSON.stringify(rows), { status: 200, headers });
}

function writeAnswer({ rows, count }: WriteAnswer): Response {
  const headers: Record<string, string> = count === undefined ? {} : { "content-range": `*/${count}` };
  return rows === undefined ? new Response(null, { status: 204, headers }) : json(200, rows, headers);
}

/**
 * A client of the given database and the requests it has sent; `sentWrites` gives those that are not reads (every `rpc`
 * among them) and `queryOf` the query string of the one request of a method to a table. Call it inside a test: it reports
 * a request the test gave no answer for when that test ends.
 */
export function fakeSupabase({ tables = {}, functions = {}, writes = {}, faults = {} }: FakeDatabase) {
  const requests: SentRequest[] = [];
  // Apart from `requests`, so that a test can compare a sent write as a whole without spelling out its query.
  const queries: { call: string; query: URLSearchParams }[] = [];
  const unanswered: string[] = [];
  // The code under test turns a failed request into a refusal of its own, which a test of a refusal would take for a pass,
  // so the test is failed from here.
  onTestFinished(() => {
    if (unanswered.length > 0) {
      throw new Error(`fake-supabase: the test gave no answer for ${unanswered.join(", ")}`);
    }
  });

  function answer(method: string, path: string): Response {
    const name = path.startsWith(REST_PATH) ? path.slice(REST_PATH.length) : "";
    if (name.startsWith(RPC_PATH)) {
      const called = name.slice(RPC_PATH.length);
      if (Object.hasOwn(functions, called)) {
        return json(200, functions[called]);
      }
    } else if (isRead(method)) {
      const rows = tables[name];
      if (rows !== undefined) {
        return readAnswer(method, rows, faults[name]);
      }
    } else {
      const write = writes[name];
      if (write !== undefined) {
        return writeAnswer(write);
      }
    }
    unanswered.push(`${method} ${path}`);
    // Not a thrown error and not 503: postgrest-js would read again.
    const message = `fake-supabase: no answer for ${method} ${path}`;
    return json(400, { code: "FAKE", message, details: "", hint: "" });
  }

  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const { pathname, searchParams } = new URL(request.url);
    const sent = await request.text();
    const body = sent === "" ? undefined : (JSON.parse(sent) as unknown);
    requests.push({ method: request.method, path: pathname, body });
    queries.push({ call: `${request.method} ${pathname}`, query: searchParams });
    return answer(request.method, pathname);
  };

  const client = createClient("http://fake.invalid", "anon", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fakeFetch },
  }) as SupabaseClient;

  function queryOf(method: string, table: string): URLSearchParams {
    const call = `${method} ${REST_PATH}${table}`;
    const found = queries.filter((entry) => entry.call === call);
    if (found.length !== 1) {
      throw new Error(`fake-supabase: ${found.length} requests ${call}, expected one`);
    }
    return found[0].query;
  }

  return { client, requests, queryOf, sentWrites: () => requests.filter(({ method }) => !isRead(method)) };
}
