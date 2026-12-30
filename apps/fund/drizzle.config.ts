import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/db/auth-schema.ts",
    "./src/fund/fund-schema.ts",
    "./src/fund/decisions/decisions-schema.ts",
    "./src/fund/desk/investor-notes-schema.ts",
    "./src/fund/runner/runner-requests-schema.ts",
    "./src/fund/team-expenses/team-expenses-schema.ts",
    "./src/fund/team-start/planned-starts-schema.ts",
    "./src/fund/team-start/start-reports-schema.ts",
    "./src/fund/team-start/start-requests-schema.ts",
    "./src/translation/translations-schema.ts",
  ],
  out: "./drizzle",
  dbCredentials: {
    url:
      process.env.FUND_DATABASE_URL_UNPOOLED ??
      process.env.FUND_DATABASE_URL ??
      "",
  },
});
