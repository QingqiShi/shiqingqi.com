ALTER TABLE "order_notes" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "investor_notes" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "file_versions" SET "archived" = true;--> statement-breakpoint
UPDATE "investor_notes" SET "archived" = true;--> statement-breakpoint
UPDATE "order_notes" SET "archived" = true;--> statement-breakpoint
UPDATE "orders" SET "archived" = true;--> statement-breakpoint
UPDATE "reminders" SET "archived" = true;--> statement-breakpoint
UPDATE "team_sessions" SET "archived" = true;--> statement-breakpoint
UPDATE "trade_log_entries" SET "archived" = true;
