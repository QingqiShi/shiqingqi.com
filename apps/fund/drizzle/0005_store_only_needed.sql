-- The owner's rule (2026-12-05): the database keeps only what the site needs and what cannot be fetched again.
-- Daily closes are a cache that values the fund: kept only of each stock the fund holds or held, from its first fill
-- (the new company of a spin-off from the spin-off), and of the benchmark from the first deposit, and of each session
-- only its close: what a seat reads of whole sessions comes from the source. The rest is what the seats looked up
-- while researching, the stocks the fund only has orders of, and the older history of the kept ones. A stored close
-- was in the share units of its fetch; without its fetch time it is kept as traded on its date, turned back by each
-- split after its date up to its fetch. The benchmark becomes a shadow account: each deposit buys the index at its
-- price at that moment, which cannot be fetched again, so it is stored with the deposit, read from the stored closes
-- before they are cut. A correction keeps the value it replaced, so it needs no stored row. The four market tables
-- are copied and truncated, not deleted from, so that their space is freed at once. The deployment that is live keeps
-- writing while this runs: the locks, held to the end of the migration's one transaction, keep a refresh from adding
-- rows or coverage between the copies and the truncate, and a fill or an order from changing what is kept. The new
-- columns lock `cash_entries` first, then come the book's tables. The columns of `daily_bars` are dropped after the
-- copies have read them. Once this commits, the deployment that is still live reads and writes the dropped columns,
-- so its pages, price job and sessions fail on prices until this build is promoted (the build runs the migration
-- first).
ALTER TABLE "cash_entries" ADD COLUMN "benchmark_shares" numeric;--> statement-breakpoint
ALTER TABLE "cash_entries" ADD COLUMN "benchmark_price" double precision;--> statement-breakpoint
ALTER TABLE "cash_entries" ADD COLUMN "benchmark_priced_at" timestamp with time zone;
--> statement-breakpoint
LOCK TABLE "fills", "orders", "spin_offs", "confirmed_splits", "data_corrections", "journal_entries" IN SHARE MODE;
--> statement-breakpoint
LOCK TABLE "instruments" IN EXCLUSIVE MODE;
--> statement-breakpoint
LOCK TABLE "daily_bars", "dividends", "splits", "market_coverage" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
-- A deposit buys the benchmark at the close of the last session that ended by the earlier of the moment it was stored
-- and its date's open: before the open, the index's price is the close before (a made-up deposit of a past date is
-- stored long after its date).
UPDATE "cash_entries" SET
  "benchmark_priced_at" = "priced"."at",
  "benchmark_price" = "priced"."close",
  "benchmark_shares" = "cash_entries"."amount_usd"::numeric / "priced"."close"::numeric
FROM (
  SELECT "deposit"."id", "moment"."at", (
    SELECT "bar"."close" FROM "daily_bars" AS "bar"
    WHERE "bar"."symbol" = '^GSPC'
    AND ("bar"."date" + time '16:00') AT TIME ZONE 'America/New_York' <= "moment"."at"
    ORDER BY "bar"."date" DESC
    LIMIT 1
  ) AS "close"
  FROM "cash_entries" AS "deposit"
  CROSS JOIN LATERAL (
    SELECT least("deposit"."created_at", ("deposit"."date" + time '09:30') AT TIME ZONE 'America/New_York') AS "at"
  ) AS "moment"
  WHERE "deposit"."kind" = 'deposit'
) AS "priced"
WHERE "cash_entries"."id" = "priced"."id" AND "priced"."close" IS NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "cash_entries" WHERE "kind" = 'deposit' AND "benchmark_shares" IS NULL) THEN
    RAISE EXCEPTION 'A deposit has no close of ^GSPC stored before it was made, so the benchmark''s shares for it cannot be set. Nothing was changed.';
  END IF;
END $$;
--> statement-breakpoint
CREATE TEMP TABLE "keep_from" ON COMMIT DROP AS
SELECT "symbol", min("since") AS "from" FROM (
  SELECT "symbol", "filled_on" AS "since" FROM "fills"
  UNION ALL SELECT "parent_symbol", "date" FROM "spin_offs"
  UNION ALL SELECT "new_symbol", "date" FROM "spin_offs"
  UNION ALL SELECT '^GSPC', "date" FROM "cash_entries" WHERE "kind" = 'deposit'
) AS "needs"
GROUP BY "symbol";
--> statement-breakpoint
CREATE TEMP TABLE "kept_daily_bars" ON COMMIT DROP AS
SELECT "daily_bars"."symbol", "daily_bars"."date", "daily_bars"."close",
  ("daily_bars"."fetched_at" AT TIME ZONE 'America/New_York')::date AS "fetched_on"
FROM "daily_bars" JOIN "keep_from" ON "keep_from"."symbol" = "daily_bars"."symbol"
WHERE "daily_bars"."date" >= "keep_from"."from";
--> statement-breakpoint
DO $$
DECLARE "split" record;
BEGIN
  FOR "split" IN SELECT "symbol", "date", "numerator", "denominator" FROM "splits" ORDER BY "symbol", "date" LOOP
    UPDATE "kept_daily_bars" SET "close" = "close" * ("split"."numerator" / "split"."denominator")
    WHERE "symbol" = "split"."symbol" AND "date" < "split"."date" AND "fetched_on" >= "split"."date";
  END LOOP;
END $$;
--> statement-breakpoint
CREATE TEMP TABLE "kept_dividends" ON COMMIT DROP AS
SELECT "dividends".* FROM "dividends" JOIN "keep_from" ON "keep_from"."symbol" = "dividends"."symbol"
WHERE "dividends"."ex_date" >= "keep_from"."from";
--> statement-breakpoint
CREATE TEMP TABLE "kept_splits" ON COMMIT DROP AS
SELECT "splits".* FROM "splits" JOIN "keep_from" ON "keep_from"."symbol" = "splits"."symbol"
WHERE "splits"."date" >= "keep_from"."from";
--> statement-breakpoint
CREATE TEMP TABLE "kept_market_coverage" ON COMMIT DROP AS
SELECT "market_coverage"."symbol", greatest("market_coverage"."fetched_from", "keep_from"."from") AS "fetched_from",
  "market_coverage"."fetched_through", "market_coverage"."fetched_at"
FROM "market_coverage" JOIN "keep_from" ON "keep_from"."symbol" = "market_coverage"."symbol"
WHERE "market_coverage"."fetched_through" >= "keep_from"."from";
--> statement-breakpoint
TRUNCATE "daily_bars", "dividends", "splits", "market_coverage";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "open";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "high";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "low";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "adj_close";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "volume";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "source";
--> statement-breakpoint
ALTER TABLE "daily_bars" DROP COLUMN "fetched_at";
--> statement-breakpoint
INSERT INTO "daily_bars" ("symbol", "date", "close") SELECT "symbol", "date", "close" FROM "kept_daily_bars";
--> statement-breakpoint
INSERT INTO "dividends" SELECT * FROM "kept_dividends";
--> statement-breakpoint
INSERT INTO "splits" SELECT * FROM "kept_splits";
--> statement-breakpoint
INSERT INTO "market_coverage" ("symbol", "fetched_from", "fetched_through", "fetched_at")
SELECT "symbol", "fetched_from", "fetched_through", "fetched_at" FROM "kept_market_coverage";
--> statement-breakpoint
-- An instrument stays while a row of the fund names it, and the benchmark's always.
DELETE FROM "instruments"
WHERE "kind" <> 'benchmark'
AND "symbol" NOT IN (SELECT "symbol" FROM "keep_from")
AND "symbol" NOT IN (SELECT "symbol" FROM "orders")
AND "symbol" NOT IN (SELECT "symbol" FROM "confirmed_splits")
AND "symbol" NOT IN (SELECT "symbol" FROM "cash_entries" WHERE "symbol" IS NOT NULL)
AND "symbol" NOT IN (SELECT "symbol" FROM "data_corrections")
AND "symbol" NOT IN (SELECT "symbol" FROM "journal_entries" WHERE "symbol" IS NOT NULL);
