ALTER TABLE "investment_views" DROP CONSTRAINT "investment_views_chain_check";--> statement-breakpoint
ALTER TABLE "investment_views" DROP CONSTRAINT "investment_views_weakest_link_check";--> statement-breakpoint
ALTER TABLE "investment_views" ALTER COLUMN "chain" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_views" ALTER COLUMN "weakest_link" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_views" ADD COLUMN "reasoning" jsonb;--> statement-breakpoint
ALTER TABLE "investment_views" ADD COLUMN "fund_does" text;--> statement-breakpoint
ALTER TABLE "investment_views" ADD CONSTRAINT "investment_views_reasoning_check" CHECK (("investment_views"."reasoning" is null) = ("investment_views"."chain" is not null) and ("investment_views"."chain" is null) = ("investment_views"."weakest_link" is null) and ("investment_views"."reasoning" is null or (jsonb_typeof("investment_views"."reasoning" -> 'steps') = 'array' and jsonb_typeof("investment_views"."reasoning" -> 'links') = 'array')));--> statement-breakpoint
ALTER TABLE "investment_views" ADD CONSTRAINT "investment_views_fund_does_check" CHECK (btrim("investment_views"."fund_does") <> '');