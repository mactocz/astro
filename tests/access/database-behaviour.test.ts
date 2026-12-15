import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DB_ACTORS,
  PLATFORM_FUNCTIONS,
  RELATIONS,
  RPC_FUNCTIONS,
  TRIGGER_FUNCTIONS,
  type ByActor,
  type DbActor,
  type FunctionDeclaration,
  type FunctionOutcome,
  type Operation,
  type RelationCase,
  type RelationDeclaration,
  type RelationOutcome,
} from "./database-declaration";
import {
  FUNCTION_RECIPES,
  RELATION_RECIPES,
  triggerRecipe,
  type Answer,
  type CallProbe,
  type FunctionRecipe,
  type ProbeContext,
  type RelationRecipe,
  type WriteProbe,
} from "./database-recipes";
import { localSupabase, removeTestData, serviceClient, type ServiceClient } from "./support/database";
import {
  anonymousClient,
  createFixtures,
  rowsOf,
  signedInClient,
  type ApiClient,
  type SignedActor,
} from "./support/fixtures";

// Every declared cell of the database, asked through PostgREST with a real token of each actor: each relation, operation
// and actor, and each function and actor. What is expected is in database-declaration.ts, the requests are in
// database-recipes.ts. A refusal is told by its cause (the SQLSTATE and the message, or an empty answer while the
// service-role key sees the row), and after a refused write the service-role key reads that nothing has changed.

type RelationName = keyof typeof RELATIONS;

const relations = Object.keys(RELATIONS) as RelationName[];
const declarationOf = (relation: RelationName): RelationDeclaration => RELATIONS[relation];
const recipeOf = (relation: RelationName): RelationRecipe<string> => RELATION_RECIPES[relation];

/** The name as PostgREST takes it, without the schema. */
const nameOf = (object: string) => object.slice(object.indexOf(".") + 1);

const reads = relations.flatMap((relation) =>
  DB_ACTORS.map((actor) => ({ relation, actor, outcome: declarationOf(relation).behaviour.select[actor] })),
);

const writes = relations.flatMap((relation) =>
  (["insert", "update", "delete"] as const).flatMap((operation) =>
    DB_ACTORS.map((actor) => {
      const outcome = declarationOf(relation).behaviour[operation][actor];
      return { relation, operation, actor, outcome };
    }),
  ),
);

const relationCases = relations.flatMap((relation) =>
  Object.entries<RelationCase>(declarationOf(relation).cases ?? {}).flatMap(
    ([title, { operation, outcomes, message }]) =>
      DB_ACTORS.flatMap((actor) => {
        const outcome = outcomes[actor];
        return outcome ? [{ relation, title, operation, actor, outcome, message }] : [];
      }),
  ),
);

const functions: Readonly<Record<string, FunctionDeclaration>> = {
  ...RPC_FUNCTIONS,
  ...PLATFORM_FUNCTIONS,
  ...TRIGGER_FUNCTIONS,
};

const recipeOfFunction = (name: string): FunctionRecipe<string> =>
  name in TRIGGER_FUNCTIONS ? triggerRecipe(nameOf(name)) : FUNCTION_RECIPES[name as keyof typeof FUNCTION_RECIPES];

const calls = Object.entries(functions).flatMap(([name, { behaviour }]) =>
  DB_ACTORS.map((actor) => ({ name, actor, outcome: behaviour[actor] })),
);

const callCases = Object.entries(functions).flatMap(([name, { cases }]) =>
  Object.entries<Readonly<Partial<ByActor<FunctionOutcome>>>>(cases ?? {}).flatMap(([title, outcomes]) =>
    DB_ACTORS.flatMap((actor) => {
      const outcome = outcomes[actor];
      return outcome ? [{ name, title, actor, outcome }] : [];
    }),
  ),
);

const causeOf = ({ error }: Answer) => (error ? { code: error.code, message: error.message } : null);

/** Each row as one text, in one order. */
function keysOf(rows: unknown, key: readonly string[]): string[] {
  return (rows as Record<string, string | number>[]).map((row) => key.map((column) => row[column]).join("/")).sort();
}

function refusalOf(relation: RelationName, outcome: "no_grant" | "rls_refused" | "PT409" | "PT429", message?: string) {
  const { kind } = declarationOf(relation);
  const name = nameOf(relation);
  if (outcome === "no_grant") {
    return { code: "42501", message: `permission denied for ${kind} ${name}` };
  }
  if (outcome === "rls_refused") {
    return { code: "42501", message: `new row violates row-level security policy for table "${name}"` };
  }
  return { code: outcome, message };
}

interface Write {
  relation: RelationName;
  operation: Exclude<Operation, "select">;
  outcome: RelationOutcome;
  message?: string;
}

async function expectWrite(write: Write, client: ApiClient, probe: WriteProbe): Promise<void> {
  const { relation, operation, outcome, message } = write;
  try {
    const before = await probe.read();
    // A change or a removal is about rows that are there: without them nothing would tell a refusal from a miss.
    if (operation !== "insert") {
      expect(before.length, "the rows the write is about").toBeGreaterThan(0);
    }
    const answer = await probe.send(client);
    const after = await probe.read();
    if (outcome === "all" || outcome === "own") {
      expect(causeOf(answer)).toBeNull();
      expect(before, "the write has something to change").not.toStrictEqual(probe.written);
      expect(after, "the rows after the write").toStrictEqual(probe.written);
      return;
    }
    expect(after, "the rows after a refused write").toStrictEqual(before);
    if (outcome === "hidden") {
      expect(causeOf(answer)).toBeNull();
      expect(answer.data, "the rows the write touched").toStrictEqual([]);
    } else {
      expect(causeOf(answer)).toStrictEqual(refusalOf(relation, outcome, message));
    }
  } finally {
    await probe.cleanUp?.();
  }
}

async function expectCall(name: string, outcome: FunctionOutcome, client: ApiClient, probe: CallProbe): Promise<void> {
  const before = await probe.read?.();
  const answer = await probe.send(client);
  const after = await probe.read?.();
  if (outcome === "own" || outcome === "nothing" || outcome === "done") {
    const result = probe.results?.[outcome];
    expect(result, `the recipe says what "${outcome}" is`).toBeDefined();
    expect(causeOf(answer)).toBeNull();
    expect(answer.data).toStrictEqual(result?.data);
    expect(after, "the rows after the call").toStrictEqual(result?.rows);
    return;
  }
  // Every other outcome leaves the rows as they were.
  expect(after, "the rows after the call").toStrictEqual(before);
  if (outcome === "not_exposed") {
    expect(answer.error?.code).toBe("PGRST202");
    expect(answer.error?.message).toContain(name);
  } else if (outcome === "no_execute") {
    expect(causeOf(answer)).toStrictEqual({ code: "42501", message: `permission denied for function ${nameOf(name)}` });
  } else if ("returns" in outcome) {
    expect(causeOf(answer)).toBeNull();
    expect(answer.data).toStrictEqual(outcome.returns);
  } else {
    expect(causeOf(answer)).toStrictEqual({ code: outcome.raises, message: outcome.message });
  }
}

describe("the behaviour of the database", () => {
  const runId = Date.now();
  let db: ServiceClient | undefined;
  let context: ProbeContext;
  let clients: Readonly<Record<DbActor, ApiClient>>;

  beforeAll(async () => {
    // Before any request: only a Supabase on this machine will do.
    const local = localSupabase();
    const service = serviceClient(local);
    db = service;
    await removeTestData(service);
    const fixtures = await createFixtures(service, runId);
    context = { db: service, fixtures };

    // Each actor signs in once for the whole run: local Auth allows 30 sign-ins in 5 minutes.
    const signIn = (actor: SignedActor) => signedInClient(local, fixtures.accounts[actor]);
    clients = {
      anonymous: anonymousClient(local),
      no_role: await signIn("no_role"),
      employee: await signIn("employee"),
      employee_unlinked: await signIn("employee_unlinked"),
      planner: await signIn("planner"),
    };
  }, 120_000);

  afterAll(async () => {
    if (db) {
      await removeTestData(db);
    }
  }, 60_000);

  // The reads come first: the writes below add rows of their own.
  it.each(reads)("$actor: select on $relation is $outcome", async ({ relation, actor, outcome }) => {
    const name = nameOf(relation);
    const { key, column, values, all, own } = recipeOf(relation).select(context);
    const columns = key.join(",");
    // The control: the rows are there, so an empty answer does not come from an empty table.
    const stored = await rowsOf(
      context.db
        .from(name)
        .select(columns)
        .in(column, [...values]),
    );
    expect(keysOf(stored, key), "the rows of the run").toStrictEqual([...all].sort());

    // A reader of everything is asked about the rows of the run; anybody else about whatever they can see at all.
    const query = clients[actor].from(name).select(columns);
    const answer = await (outcome === "all" ? query.in(column, [...values]) : query);
    if (outcome === "no_grant") {
      expect(causeOf(answer)).toStrictEqual(refusalOf(relation, outcome));
      return;
    }
    expect(causeOf(answer)).toBeNull();
    if (outcome === "own") {
      expect(own, "the recipe names the rows of the actor").toBeDefined();
    }
    const seen = outcome === "all" ? all : outcome === "own" ? (own ?? []) : [];
    expect(keysOf(answer.data, key)).toStrictEqual([...seen].sort());
  });

  it.each(writes)("$actor: $operation on $relation is $outcome", async ({ relation, operation, actor, outcome }) => {
    const probe = await recipeOf(relation)[operation](context, actor);

    await expectWrite({ relation, operation, outcome }, clients[actor], probe);

    // Who writes their own rows only is refused somebody else's: a new row by a policy, an existing one by hiding it.
    if (outcome === "own") {
      expect(probe.foreign, "the recipe names the write about somebody else").toBeDefined();
      if (probe.foreign) {
        const refused = operation === "insert" ? "rls_refused" : "hidden";
        await expectWrite({ relation, operation, outcome: refused }, clients[actor], probe.foreign);
      }
    }
  });

  it.each(relationCases)(
    "$actor: $title ($relation) is $outcome",
    async ({ relation, title, operation, actor, outcome, message }) => {
      const probe = await recipeOf(relation).cases[title](context, actor);

      await expectWrite({ relation, operation, outcome, message }, clients[actor], probe);
    },
  );

  it.each(calls)("$actor: $name gives $outcome", async ({ name, actor, outcome }) => {
    const probe = await recipeOfFunction(name).call(context, actor);

    await expectCall(name, outcome, clients[actor], probe);
  });

  it.each(callCases)("$actor: $name, $title, gives $outcome", async ({ name, title, actor, outcome }) => {
    const probe = await recipeOfFunction(name).cases[title](context, actor);

    await expectCall(name, outcome, clients[actor], probe);
  });
});
