ALTER TABLE "file_versions" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "team_sessions" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "trade_log_entries" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "file_versions" SET "archived" = true;--> statement-breakpoint
UPDATE "orders" SET "archived" = true;--> statement-breakpoint
UPDATE "reminders" SET "archived" = true;--> statement-breakpoint
UPDATE "team_sessions" SET "archived" = true;--> statement-breakpoint
UPDATE "trade_log_entries" SET "archived" = true;
