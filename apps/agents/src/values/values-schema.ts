import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";
import { projects } from "#src/projects/projects-schema.ts";

/**
 * Every text, choice and switch of the agents. Rows are only added, by the
 * user in the console, by Claude Code and by migrations: the newest row of an agent's key
 * is the current value, and the older ones are its history.
 */
export const harnessValues = pgTable(
  "harness_values",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    /** The migrations that change the words of this repository's agents name no project, so the default is theirs. */
    projectId: uuid("project_id")
      .notNull()
      .default(sql.raw(`'${FIRST_PARTY_PROJECT_ID}'`))
      .references(() => projects.id, { onDelete: "cascade" }),
    agentId: text("agent_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("harness_values_newest_idx").on(
      table.projectId,
      table.agentId,
      table.key,
      // The order of a plain `ORDER BY id DESC`. drizzle's default is NULLS
      // LAST, and Postgres does not use such an index for that order.
      table.id.desc().nullsFirst(),
    ),
  ],
);

export const valuesSchema = { harnessValues };
