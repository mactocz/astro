import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import {
  BUCKETS,
  EXPOSED_SCHEMAS,
  PLATFORM_FUNCTIONS,
  PUBLICATIONS,
  RELATIONS,
  RPC_FUNCTIONS,
  TRIGGER_FUNCTIONS,
  type FunctionDeclaration,
  type RelationDeclaration,
  type Scope,
} from "./database-declaration";
import { readCatalog, type ApiRole, type Catalog } from "./support/catalog";

// The catalog of the local database against database-declaration.ts, both ways. Each side becomes one entry for each
// object, under a name that says what it is, so that a failure names the object.

const API_ROLES: readonly ApiRole[] = ["anon", "authenticated"];

const sorted = (values: readonly string[]) => [...values].sort();

const oneLine = (text: string | null) => (text === null ? null : text.replace(/\s+/g, " ").trim());

type RoleGrants = Readonly<Partial<Record<ApiRole, Readonly<Partial<Record<string, Scope>>>>>>;

/** Both roles, each with what it holds, and every list of columns in one order. */
function grantsEntry(grants: RoleGrants) {
  return Object.fromEntries(
    API_ROLES.map((role) => {
      const held: Readonly<Partial<Record<string, Scope>>> = grants[role] ?? {};
      const privileges = Object.entries(held).flatMap(([privilege, scope]): [string, Scope][] =>
        scope === undefined ? [] : [[privilege, scope === "all" ? scope : sorted(scope)]],
      );
      return [role, Object.fromEntries(privileges)];
    }),
  );
}

interface PolicyParts {
  command: string;
  permissive: boolean;
  roles: readonly string[];
  using: string | null;
  withCheck: string | null;
}

const policyEntry = ({ command, permissive, roles, using, withCheck }: PolicyParts) => ({
  command,
  permissive,
  roles: sorted(roles),
  using: oneLine(using),
  withCheck: oneLine(withCheck),
});

function declaredObjects(): Map<string, unknown> {
  const objects = new Map<string, unknown>();
  for (const [relation, declaration] of Object.entries<RelationDeclaration>(RELATIONS)) {
    const { kind, rls, securityInvoker, grants, policies } = declaration;
    const triggers: NonNullable<RelationDeclaration["triggers"]> = declaration.triggers ?? {};
    objects.set(`relation ${relation}`, { kind, rls, securityInvoker, grants: grantsEntry(grants) });
    for (const [name, policy] of Object.entries(policies)) {
      objects.set(`policy ${relation} "${name}"`, policyEntry(policy));
    }
    for (const [name, trigger] of Object.entries(triggers)) {
      const definition = `CREATE TRIGGER ${name} ${trigger.timing} ON ${relation} FOR EACH ROW WHEN (${trigger.when}) EXECUTE FUNCTION public.${trigger.function}()`;
      objects.set(`trigger ${relation} ${name}`, { enabled: "O", definition: oneLine(definition) });
    }
  }
  const functions: Record<string, FunctionDeclaration> = {
    ...RPC_FUNCTIONS,
    ...TRIGGER_FUNCTIONS,
    ...PLATFORM_FUNCTIONS,
  };
  for (const [name, { args, result, securityDefiner, execute }] of Object.entries(functions)) {
    objects.set(`function ${name}(${args})`, { result, securityDefiner, execute: sorted(execute) });
  }
  for (const [name, { allTables, tables }] of Object.entries(PUBLICATIONS)) {
    objects.set(`publication ${name}`, { allTables, tables: sorted(tables) });
  }
  for (const [id, bucket] of Object.entries(BUCKETS)) {
    objects.set(`bucket ${id}`, { public: bucket.public });
  }
  return objects;
}

function foundObjects(catalog: Catalog): Map<string, unknown> {
  const objects = new Map<string, unknown>();
  for (const { schema, name, kind, rls, securityInvoker, grants } of catalog.relations) {
    objects.set(`relation ${schema}.${name}`, { kind, rls, securityInvoker, grants: grantsEntry(grants) });
  }
  for (const { schema, table, name, ...policy } of catalog.policies) {
    objects.set(`policy ${schema}.${table} "${name}"`, policyEntry(policy));
  }
  for (const { schema, relation, name, enabled, definition } of catalog.triggers) {
    objects.set(`trigger ${schema}.${relation} ${name}`, { enabled, definition: oneLine(definition) });
  }
  for (const { schema, signature, result, securityDefiner, execute } of catalog.functions) {
    objects.set(`function ${schema}.${signature}`, { result, securityDefiner, execute: sorted(execute) });
  }
  for (const { name, allTables, tables } of catalog.publications) {
    objects.set(`publication ${name}`, { allTables, tables: sorted(tables) });
  }
  for (const bucket of catalog.buckets) {
    objects.set(`bucket ${bucket.id}`, { public: bucket.public });
  }
  return objects;
}

/** `[api] schemas` of supabase/config.toml, which is all this reads of the file. */
async function configuredSchemas(): Promise<string[]> {
  const config = await readFile(new URL("../../supabase/config.toml", import.meta.url), "utf8");
  // The section ends where the next header starts.
  const section =
    config
      .split(/^\[api\]\s*$/m)
      .at(1)
      ?.split(/^\[/m)
      .at(0) ?? "";
  const list = /^schemas\s*=\s*\[([^\]]*)\]/m.exec(section)?.[1] ?? "";
  return sorted([...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]));
}

const declared = declaredObjects();

const columnLists = Object.entries<RelationDeclaration>(RELATIONS).flatMap(([relation, { columns }]) =>
  columns ? [{ relation, columns }] : [],
);

describe("the catalog of the local database", () => {
  let catalog: Catalog;
  let found: Map<string, unknown>;

  beforeAll(() => {
    catalog = readCatalog();
    found = foundObjects(catalog);
  }, 120_000);

  it("is read for the schemas the API exposes, which are the declared ones", async () => {
    const expected = sorted(EXPOSED_SCHEMAS);

    expect(await configuredSchemas(), "[api] schemas of supabase/config.toml").toStrictEqual(expected);
    expect(sorted(catalog.schemas), "the schemas of tests/access/catalog.sql").toStrictEqual(expected);
  });

  it("holds no object that is not declared", () => {
    const undeclared = [...found.keys()].filter((object) => !declared.has(object));

    expect(undeclared, "in the database, not in database-declaration.ts").toStrictEqual([]);
  });

  it("holds every declared object", () => {
    const missing = [...declared.keys()].filter((object) => !found.has(object));

    expect(missing, "in database-declaration.ts, not in the database").toStrictEqual([]);
  });

  it.each([...declared])("%s is as declared", (object, entry) => {
    expect(found.get(object), object).toStrictEqual(entry);
  });

  it.each(columnLists)("relation $relation has the declared columns and no other", ({ relation, columns }) => {
    const table = catalog.relations.find(({ schema, name }) => `${schema}.${name}` === relation);

    expect(sorted(table?.columns ?? []), relation).toStrictEqual(sorted(columns));
  });
});
