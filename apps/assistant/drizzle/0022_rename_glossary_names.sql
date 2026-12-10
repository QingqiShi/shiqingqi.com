ALTER TABLE "user_settings" RENAME COLUMN "digest_hour" TO "report_hour";--> statement-breakpoint
ALTER TABLE "user_settings" RENAME CONSTRAINT "user_settings_digest_hour_check" TO "user_settings_report_hour_check";--> statement-breakpoint
ALTER TABLE "user_settings" RENAME COLUMN "organise_notes" TO "organise_instructions";--> statement-breakpoint
ALTER TABLE "todos" RENAME COLUMN "owner_edited_fields" TO "user_edited_fields";--> statement-breakpoint
ALTER TABLE "todos" RENAME CONSTRAINT "todos_calendar_slot_whole" TO "todos_calendar_time_block_whole";--> statement-breakpoint
UPDATE "todos" SET "created_by" = 'user' WHERE "created_by" = 'owner';--> statement-breakpoint
UPDATE "agent_runs" SET "status" = 'limit-reached' WHERE "status" = 'stopped';--> statement-breakpoint
UPDATE "morning_report_previews" SET "error" = 'no-mail-account' WHERE "error" = 'no-mailbox';
