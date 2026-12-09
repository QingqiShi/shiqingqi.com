CREATE TABLE "investor_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investor_notes_body_check" CHECK (btrim("investor_notes"."body") <> '')
);
--> statement-breakpoint
CREATE INDEX "investor_notes_created_at_idx" ON "investor_notes" USING btree ("created_at");