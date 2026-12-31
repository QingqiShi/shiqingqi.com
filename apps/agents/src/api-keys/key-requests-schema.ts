import {
  customType,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });

/** Keys that a coding agent asked for and that no person has approved yet. They open nothing, so they belong to no project. */
export const keyRequests = pgTable("key_requests", {
  /** The last part of the link on which a person approves the key. It says nothing about the key. */
  id: uuid("id").primaryKey(),
  /** The name that the coding agent gave for the app. */
  app: text("app").notNull(),
  ending: text("ending").notNull(),
  keyHash: bytea("key_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const keyRequestsSchema = { keyRequests };
