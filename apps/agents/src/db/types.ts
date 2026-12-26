import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { schema } from "./schema.ts";

export type AgentsDb = PgDatabase<PgQueryResultHKT, typeof schema>;
