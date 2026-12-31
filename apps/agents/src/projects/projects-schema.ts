import { pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

/** What keeps the agents of one customer apart from those of another. Every user belongs to one project. */
export const projects = pgTable("projects", {
  id: uuid("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  /** When the user deleted the account. Everything in the project stays, and a recovery of the account brings it back. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const projectsSchema = { projects };
