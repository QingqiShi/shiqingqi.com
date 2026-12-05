-- The content of the team's files leaves the database for the blob store (the owner's request, 2026-12-05: it was the
-- fastest growing part of the database). A version keeps the sha256 of its content, which names its blob
-- (`files/<sha256>.gz`), and its length in characters. A blob cannot be written from SQL, so each distinct content is
-- parked in `file_contents_to_move`, in this migration's transaction, and `moveFileContents` (run after the migrations,
-- under their lock) puts it in the blob store, reads it back, and only then deletes it and finally drops the table, which
-- is not in the schema. The versions are copied, truncated and put back, so that the space of their content is freed at
-- once. Once this commits, the deployment that is still live reads and writes the dropped column, so the files pages and
-- the runner's file tools fail until this build is promoted (the build runs the migration first).
LOCK TABLE "file_versions" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
CREATE TABLE "file_contents_to_move" (
	"sha256" text PRIMARY KEY NOT NULL,
	"content" text NOT NULL
);--> statement-breakpoint
CREATE TEMPORARY TABLE "file_versions_kept" AS
SELECT
	"id", "path", "version", "deleted", "reason", "author", "author_among", "restored_from", "told_in_meeting_id",
	"meeting_id", "created_at", "content",
	CASE WHEN "deleted" THEN NULL ELSE encode(sha256(convert_to("content", 'UTF8')), 'hex') END AS "sha256",
	CASE WHEN "deleted" THEN 0 ELSE char_length("content") END AS "size"
FROM "file_versions";--> statement-breakpoint
INSERT INTO "file_contents_to_move" ("sha256", "content")
SELECT DISTINCT ON ("sha256") "sha256", "content" FROM "file_versions_kept" WHERE "sha256" IS NOT NULL
ORDER BY "sha256";--> statement-breakpoint
TRUNCATE "file_versions";--> statement-breakpoint
ALTER TABLE "file_versions" DROP COLUMN "content";--> statement-breakpoint
ALTER TABLE "file_versions" ADD COLUMN "sha256" text;--> statement-breakpoint
ALTER TABLE "file_versions" ADD COLUMN "size" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "file_versions" ADD CONSTRAINT "file_versions_content_check" CHECK ("file_versions"."deleted" = ("file_versions"."sha256" is null));--> statement-breakpoint
INSERT INTO "file_versions" (
	"id", "path", "version", "deleted", "reason", "author", "author_among", "restored_from", "told_in_meeting_id",
	"meeting_id", "created_at", "sha256", "size"
)
SELECT
	"id", "path", "version", "deleted", "reason", "author", "author_among", "restored_from", "told_in_meeting_id",
	"meeting_id", "created_at", "sha256", "size"
FROM "file_versions_kept";--> statement-breakpoint
DROP TABLE "file_versions_kept";
