import {
  customType,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "#src/projects/projects-schema.ts";
import { FIRST_APP } from "./app-name.ts";

const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });

/** The keys with which the servers of a project's apps call the API. Only the hash of a key is stored. */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    /** The key opens only the agents that this app registered. */
    app: text("app").notNull().default(FIRST_APP),
    /** The last characters of the key, so that the user can tell two keys apart. */
    ending: text("ending").notNull(),
    keyHash: bytea("key_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    /** When the user deleted it. The row stays, so that the user can restore it. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [index("api_keys_project_idx").on(table.projectId)],
);

export const apiKeysSchema = { apiKeys };
