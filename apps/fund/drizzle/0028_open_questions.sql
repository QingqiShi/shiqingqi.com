CREATE TABLE "research_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text,
	"view" text,
	"question" text NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_in" uuid,
	"written_by" text NOT NULL,
	"findings" text,
	"findings_at" timestamp with time zone,
	"findings_in" uuid,
	"result" text,
	"answer" text,
	"closed_at" timestamp with time zone,
	"closed_in" uuid,
	CONSTRAINT "research_questions_about_check" CHECK (num_nonnulls("research_questions"."symbol", "research_questions"."view") = 1),
	CONSTRAINT "research_questions_text_check" CHECK (btrim("research_questions"."question") <> '' and btrim("research_questions"."findings") <> '' and btrim("research_questions"."answer") <> ''),
	CONSTRAINT "research_questions_findings_check" CHECK (("research_questions"."findings" is null) = ("research_questions"."findings_at" is null)),
	CONSTRAINT "research_questions_closed_check" CHECK (num_nonnulls("research_questions"."result", "research_questions"."answer", "research_questions"."closed_at") in (0, 3))
);
--> statement-breakpoint
ALTER TABLE "research_questions" ADD CONSTRAINT "research_questions_symbol_instruments_symbol_fk" FOREIGN KEY ("symbol") REFERENCES "public"."instruments"("symbol") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_questions" ADD CONSTRAINT "research_questions_opened_in_team_sessions_id_fk" FOREIGN KEY ("opened_in") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_questions" ADD CONSTRAINT "research_questions_findings_in_team_sessions_id_fk" FOREIGN KEY ("findings_in") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_questions" ADD CONSTRAINT "research_questions_closed_in_team_sessions_id_fk" FOREIGN KEY ("closed_in") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "research_questions_symbol_idx" ON "research_questions" USING btree ("symbol");--> statement-breakpoint
CREATE INDEX "research_questions_view_idx" ON "research_questions" USING btree ("view");