ALTER TABLE "investment_cases" DROP CONSTRAINT "investment_cases_confidence_check";--> statement-breakpoint
ALTER TABLE "investment_views" DROP CONSTRAINT "investment_views_confidence_check";--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "confidence" SET DATA TYPE text USING CASE
	WHEN "confidence" < 0.4 THEN 'low'
	WHEN "confidence" < 0.6 THEN 'medium'
	WHEN "confidence" >= 0.6 THEN 'high'
END;--> statement-breakpoint
ALTER TABLE "investment_views" ALTER COLUMN "confidence" SET DATA TYPE text USING CASE
	WHEN "confidence" < 0.4 THEN 'low'
	WHEN "confidence" < 0.6 THEN 'medium'
	WHEN "confidence" >= 0.6 THEN 'high'
END;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_confidence_check" CHECK ("investment_cases"."confidence" in ('low', 'medium', 'high'));--> statement-breakpoint
ALTER TABLE "investment_views" ADD CONSTRAINT "investment_views_confidence_check" CHECK ("investment_views"."confidence" in ('low', 'medium', 'high'));