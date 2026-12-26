import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/db/auth-schema.ts", "./src/edits/edits-schema.ts"],
  out: "./drizzle",
  dbCredentials: {
    url:
      process.env.AGENTS_DATABASE_URL_UNPOOLED ??
      process.env.AGENTS_DATABASE_URL ??
      "",
  },
});
