import { PGlite } from "@electric-sql/pglite";
import { servePglite } from "@tuja/dev-tools/serve-pglite";
import { Pool } from "pg";
import { afterAll } from "vitest";
import { loadMigratedDataDir } from "./load-migrated-data-dir.ts";

/** How to restore a database that a test changed to the migrated state. */
interface ResetPlan {
  /** Counts the rows of each system catalog and finds the newest row of each. */
  catalogStateSql: string;
  clearSql: string;
  /** The tables that the migrations fill, with their rows in COPY format. */
  seededTables: { name: string; rows: Blob }[];
  restoreSequencesSql: string;
}

interface OpenedClient {
  client: PGlite;
  catalogState: string;
}

async function generatedSql(client: PGlite, query: string) {
  const { rows } = await client.query<{ sql: string | null }>(query);
  return rows[0]?.sql ?? "";
}

async function makeResetPlan(client: PGlite): Promise<ResetPlan> {
  const catalogStateSql = await generatedSql(
    client,
    `select string_agg(format('select %L as catalog, count(*)::text as count, max(xmin::text::bigint)::text as newest from pg_catalog.%I', relname, relname), ' union all ' order by relname) as sql
     from pg_class where relnamespace = 'pg_catalog'::regnamespace and relkind = 'r'`,
  );
  const { rows: tables } = await client.query<{ name: string }>(
    `select format('%I.%I', n.nspname, c.relname) as name
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r'
       and n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\\_toast%'
       and n.nspname not like 'pg\\_temp%'
     order by 1`,
  );
  const seededTables: ResetPlan["seededTables"] = [];
  for (const { name } of tables) {
    const { blob } = await client.query(`copy ${name} to '/dev/blob'`);
    if (blob && blob.size > 0) seededTables.push({ name, rows: blob });
  }
  const restoreSequencesSql = await generatedSql(
    client,
    `select string_agg(format('select setval(%L, %s, %L);', format('%I.%I', schemaname, sequencename), coalesce(last_value, start_value), last_value is not null), ' ') as sql
     from pg_sequences`,
  );
  return {
    catalogStateSql,
    // A `delete` leaves the freed space for the next rows to fill. Then rows
    // that an `order by` does not separate can come back in a different order
    // than in a new database. `truncate` leaves the tables empty.
    clearSql: `truncate ${tables.map(({ name }) => name).join(", ")};`,
    seededTables,
    restoreSequencesSql,
  };
}

async function readCatalogState(client: PGlite, plan: ResetPlan) {
  return JSON.stringify((await client.query(plan.catalogStateSql)).rows);
}

/**
 * Restores the data, sequences and session of the database to the migrated
 * state. Returns false when the test changed the schema, roles or another
 * catalog, which a reset does not undo.
 */
async function reset(opened: OpenedClient, plan: ResetPlan) {
  const { client } = opened;
  await client.exec("discard all");
  if ((await readCatalogState(client, plan)) !== opened.catalogState) {
    return false;
  }
  // The replica role turns off triggers, which include the foreign keys, so
  // the order of the copies does not matter.
  await client.exec(
    `begin; set local session_replication_role = replica; ${plan.clearSql}`,
  );
  for (const { name, rows } of plan.seededTables) {
    await client.query(`copy ${name} from '/dev/blob'`, [], { blob: rows });
  }
  await client.exec(`${plan.restoreSequencesSql} commit;`);
  // `truncate` changes the rows of `pg_class` that it empties.
  opened.catalogState = await readCatalogState(client, plan);
  return true;
}

/** A `pg` Pool, the driver that production uses, on the database of `client`. */
export async function openPglitePool(
  client: PGlite,
  { maxConnections }: { maxConnections: number },
) {
  const server = await servePglite(client, { host: "127.0.0.1", port: 0 });
  const pool = new Pool({
    connectionString: `postgres://postgres@127.0.0.1:${String(server.port)}/postgres`,
    max: maxConnections,
    connectionTimeoutMillis: 5000,
  });
  let isClosed = false;
  return {
    pool,
    close: async () => {
      if (isClosed) return;
      isClosed = true;
      await pool.end();
      await server.close();
    },
  };
}

/**
 * Empty, migrated, in-memory Postgres databases for the tests of one file.
 * The first one opens the cached migrated database. A later one resets a
 * database that a test closed, which is much faster than a new one.
 *
 * Call this at the top level of a module that test files import, because it
 * adds the `afterAll` hook that closes the databases.
 */
export function makeTestDatabases({
  migrationsFolder,
  finishMigration,
}: {
  migrationsFolder: string;
  /** What the app does to the database after the migrations. */
  finishMigration?: (client: PGlite) => Promise<unknown>;
}) {
  let migratedDataDir: Promise<Blob> | null = null;
  let resetPlan: Promise<ResetPlan> | null = null;
  const closedClients: OpenedClient[] = [];

  afterAll(async () => {
    await Promise.all(
      closedClients.splice(0).map(({ client }) => client.close()),
    );
  });

  async function openClient(): Promise<OpenedClient> {
    migratedDataDir ??= loadMigratedDataDir(migrationsFolder);
    // In PGlite 0.5.10, `close` waits for the running queries. A database that
    // the caller never queries does not become ready, so `close` would wait
    // forever. `create` waits until the database is ready.
    const client = await PGlite.create({ loadDataDir: await migratedDataDir });
    await finishMigration?.(client);
    resetPlan ??= makeResetPlan(client);
    const catalogState = await readCatalogState(client, await resetPlan);
    return { client, catalogState };
  }

  async function takeClient(): Promise<OpenedClient> {
    const closed = closedClients.pop();
    const plan = await resetPlan;
    if (closed && plan) {
      const isReset = await reset(closed, plan).catch(() => false);
      if (isReset) return closed;
      await closed.client.close();
    }
    return openClient();
  }

  /** A database with PGlite's own client. A query after `close` fails. */
  async function open() {
    const opened = await takeClient();
    const { proxy, revoke } = Proxy.revocable(opened.client, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key, target);
        if (typeof value !== "function") return value;
        const bound: unknown = value.bind(target);
        return bound;
      },
    });
    let isClosed = false;
    return {
      client: proxy,
      close: () => {
        if (!isClosed) {
          isClosed = true;
          revoke();
          closedClients.push(opened);
        }
        return Promise.resolve();
      },
    };
  }

  /** A database behind a `pg` Pool, the driver that production uses. */
  async function openPool({ maxConnections }: { maxConnections: number }) {
    const { client, close } = await open();
    const served = await openPglitePool(client, { maxConnections });
    return {
      pool: served.pool,
      close: async () => {
        await served.close();
        await close();
      },
    };
  }

  return { open, openPool };
}
