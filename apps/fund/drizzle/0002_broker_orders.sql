-- Nothing records "not filled" any more: an order with no fill recorded has not filled.
DELETE FROM "journal_entries" WHERE "kind" = 'not_filled';--> statement-breakpoint
-- A buy needs only a price of its symbol, so the fund keeps no list of the stocks it may buy.
DROP TABLE "universe_updates";--> statement-breakpoint
CREATE TABLE "order_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_notes_body_check" CHECK (btrim("order_notes"."body") <> '')
);
--> statement-breakpoint
CREATE TABLE "start_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reported_at" timestamp with time zone NOT NULL,
	"reason" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_notes" ADD CONSTRAINT "order_notes_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_notes_order_id_idx" ON "order_notes" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "start_reports_reported_at_idx" ON "start_reports" USING btree ("reported_at");--> statement-breakpoint
ALTER TABLE "instruments" DROP COLUMN "active";--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "checked_through";