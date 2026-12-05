-- The owner, and only the owner, corrects a stored close (2026-12-05); the team's corrections of market data and
-- their tools are gone. Production holds no correction of the team, so the table is dropped rather than converted:
-- the guard stops here, changing nothing, if one was made after all.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "data_corrections") THEN
    RAISE EXCEPTION 'data_corrections holds a correction of the team, which this migration would drop. Nothing was changed.';
  END IF;
END $$;
--> statement-breakpoint
DROP TABLE "data_corrections";
--> statement-breakpoint
CREATE TABLE "close_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"date" date NOT NULL,
	"close" double precision NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "close_corrections_symbol_date" UNIQUE("symbol","date")
);
--> statement-breakpoint
ALTER TABLE "close_corrections" ADD CONSTRAINT "close_corrections_symbol_instruments_symbol_fk" FOREIGN KEY ("symbol") REFERENCES "public"."instruments"("symbol") ON DELETE no action ON UPDATE no action;