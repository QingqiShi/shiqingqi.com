ALTER TABLE "meetings" DROP CONSTRAINT "meetings_date_unique";--> statement-breakpoint
ALTER TABLE "reminders" DROP CONSTRAINT "reminders_delivered_in_meeting_id_meetings_id_fk";
--> statement-breakpoint
CREATE INDEX "meetings_opened_at_idx" ON "meetings" USING btree ("opened_at");--> statement-breakpoint
ALTER TABLE "reminders" DROP COLUMN "delivered_in_meeting_id";--> statement-breakpoint
UPDATE "meetings" SET "status" = 'closed' WHERE "status" = 'abandoned';--> statement-breakpoint
UPDATE "reminders" SET "status" = 'pending' WHERE "status" = 'delivered';
