ALTER TABLE "orders" ALTER COLUMN "rationale" DROP NOT NULL;--> statement-breakpoint
INSERT INTO "file_versions" ("path", "version", "deleted", "reason", "author", "size")
SELECT "path", "version" + 1, true, '', 'owner', 0
FROM (
  SELECT "path", "version", "deleted", "archived"
  FROM "file_versions"
  WHERE "path" = 'thesis.md'
  ORDER BY "version" DESC
  LIMIT 1
) AS "latest"
WHERE NOT "deleted" AND NOT "archived";
