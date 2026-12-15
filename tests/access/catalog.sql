-- Everything that decides who reaches what in the schemas the API exposes, as one JSON document. Read only: one select
-- over the system catalogs, run by tests/access/support/catalog.ts with `supabase db query --local`, which takes a single
-- statement. tests/access/database-declaration.ts says what the document has to hold.
with pinned as materialized (
  -- pg_get_expr (the conditions of policies) and pg_get_triggerdef leave out the schema of a name that the search_path
  -- reaches, so their text would depend on the session. With an empty one every name outside pg_catalog is written with
  -- its schema. The setting ends with this statement.
  select set_config('search_path', '', true) as search_path
),
-- The list of [api] schemas in supabase/config.toml. The test compares this one and that one with the declaration.
exposed (name) as (
  values ('public'), ('graphql_public')
),
-- The two roles a caller of the API has: no token, and a signed-in user. has_*_privilege answers for what the role can
-- do, a grant to PUBLIC included.
api_roles (name) as (
  values ('anon'), ('authenticated')
)
-- non-obvious: the order in which the parts of one statement run is not promised in general. The case makes the
-- document wait for the row of `pinned`, so every name in it is written under the empty search_path.
select case when pinned.search_path = '' then jsonb_build_object(
  'serverVersion', current_setting('server_version_num')::int,
  'schemas', (select jsonb_agg(exposed.name order by exposed.name) from exposed),

  -- Tables, views, materialized views, foreign tables and sequences: indexes and composite types hold no privileges.
  -- A privilege is 'all' (the whole relation) or the list of the columns it is held on; one that is not held is absent.
  'relations', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', namespace.nspname,
      'name', relation.relname,
      'kind', case relation.relkind
        when 'r' then 'table'
        when 'p' then 'partitioned table'
        when 'v' then 'view'
        when 'm' then 'materialized view'
        when 'f' then 'foreign table'
        when 'S' then 'sequence'
      end,
      'rls', relation.relrowsecurity,
      'securityInvoker', coalesce((
        select option.option_value::boolean
        from pg_options_to_table(relation.reloptions) as option
        where option.option_name = 'security_invoker'
      ), false),
      'columns', (
        select coalesce(jsonb_agg(attribute.attname order by attribute.attnum), '[]')
        from pg_attribute as attribute
        where attribute.attrelid = relation.oid and attribute.attnum > 0 and not attribute.attisdropped
      ),
      'grants', (
        select jsonb_object_agg(role.name, (
          select coalesce(jsonb_object_agg(held.privilege, held.scope) filter (where held.scope is not null), '{}')
          from (
            select privilege.name as privilege,
              case
                when relation.relkind = 'S' then
                  case when has_sequence_privilege(role.name, relation.oid, privilege.name) then to_jsonb('all'::text) end
                when has_table_privilege(role.name, relation.oid, privilege.name) then to_jsonb('all'::text)
                -- Only these four can be granted on a column.
                when privilege.name in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') then (
                  select jsonb_agg(attribute.attname order by attribute.attnum)
                  from pg_attribute as attribute
                  where attribute.attrelid = relation.oid
                    and attribute.attnum > 0
                    and not attribute.attisdropped
                    and has_column_privilege(role.name, relation.oid, attribute.attnum, privilege.name)
                )
              end as scope
            from unnest(case
              when relation.relkind = 'S' then array['SELECT', 'UPDATE', 'USAGE']
              -- MAINTAIN exists from Postgres 17. Asked on an older one the statement would end in an unreadable error, so
              -- it is left out there and tests/access/support/catalog.ts refuses the document by 'serverVersion'.
              else array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
                || case when current_setting('server_version_num')::int >= 170000 then array['MAINTAIN'] else array[]::text[] end
            end) as privilege (name)
          ) as held
        ))
        from api_roles as role
      )
    ) order by namespace.nspname, relation.relname), '[]')
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname in (select exposed.name from exposed)
      and relation.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
  ),

  'functions', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', namespace.nspname,
      'signature', procedure.proname || '(' || pg_get_function_identity_arguments(procedure.oid) || ')',
      -- A procedure has no result.
      'result', coalesce(pg_get_function_result(procedure.oid), 'procedure'),
      'securityDefiner', procedure.prosecdef,
      'execute', (
        select coalesce(jsonb_agg(role.name order by role.name), '[]')
        from api_roles as role
        where has_function_privilege(role.name, procedure.oid, 'EXECUTE')
      )
    ) order by namespace.nspname, procedure.proname, pg_get_function_identity_arguments(procedure.oid)), '[]')
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname in (select exposed.name from exposed)
  ),

  -- The internal triggers are those behind foreign keys. 'enabled' is O for a trigger that fires as usual.
  'triggers', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', namespace.nspname,
      'relation', relation.relname,
      'name', trigger.tgname,
      'enabled', trigger.tgenabled,
      'definition', pg_get_triggerdef(trigger.oid)
    ) order by namespace.nspname, relation.relname, trigger.tgname), '[]')
    from pg_trigger as trigger
    join pg_class as relation on relation.oid = trigger.tgrelid
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname in (select exposed.name from exposed) and not trigger.tgisinternal
  ),

  'policies', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', policy.schemaname,
      'table', policy.tablename,
      'name', policy.policyname,
      'command', policy.cmd,
      'permissive', policy.permissive = 'PERMISSIVE',
      'roles', policy.roles,
      'using', policy.qual,
      'withCheck', policy.with_check
    ) order by policy.schemaname, policy.tablename, policy.policyname), '[]')
    from pg_policies as policy
    where policy.schemaname in (select exposed.name from exposed)
  ),

  -- What Realtime and logical replication send out, of any schema.
  'publications', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', publication.pubname,
      'allTables', publication.puballtables,
      'tables', (
        select coalesce(jsonb_agg(published.schemaname || '.' || published.tablename
          order by published.schemaname, published.tablename), '[]')
        from pg_publication_tables as published
        where published.pubname = publication.pubname
      )
    ) order by publication.pubname), '[]')
    from pg_publication as publication
  ),

  -- storage.buckets is made by the storage service, which CI does not start. A table named in a statement has to exist
  -- when the statement is parsed, so the read is a text that query_to_xml runs only when the table is there.
  'buckets', case
    when to_regclass('storage.buckets') is null then '[]'::jsonb
    else (
      select coalesce(jsonb_agg(jsonb_build_object('id', bucket.id, 'public', bucket.public) order by bucket.id), '[]')
      from xmltable(
        '/table/row' passing query_to_xml('select id, public from storage.buckets', false, false, '')
        columns id text, public boolean
      ) as bucket
    )
  end
) end as catalog
from pinned;
