UPDATE "morning_reports" SET "content" = ("content" - 'unreadMailboxes') || jsonb_build_object('unreadMailAccounts', "content"->'unreadMailboxes') WHERE "content" ? 'unreadMailboxes';--> statement-breakpoint
UPDATE "morning_report_previews" SET "content" = ("content" - 'unreadMailboxes') || jsonb_build_object('unreadMailAccounts', "content"->'unreadMailboxes') WHERE "content" ? 'unreadMailboxes';
