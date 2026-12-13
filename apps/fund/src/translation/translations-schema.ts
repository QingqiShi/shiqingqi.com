import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * The Chinese translation of a text that the team wrote, shown to the
 * investor in place of the text. `key` hashes the text with the model and
 * the prompt that translated it. A short translation is in `text`; a long one
 * is the gzipped blob `translations/<key>.gz`, and `text` is null.
 */
export const teamTextTranslations = pgTable("team_text_translations", {
  key: text("key").primaryKey(),
  text: text("text"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const translationsSchema = { teamTextTranslations };
