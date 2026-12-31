import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/projects/projects-schema.ts",
    "./src/db/auth-schema.ts",
    "./src/values/values-schema.ts",
    "./src/api-keys/api-keys-schema.ts",
    "./src/api-keys/key-requests-schema.ts",
    "./src/integration/registered-agents-schema.ts",
  ],
  out: "./drizzle",
  dbCredentials: {
    url:
      process.env.AGENTS_DATABASE_URL_UNPOOLED ??
      process.env.AGENTS_DATABASE_URL ??
      "",
  },
});
