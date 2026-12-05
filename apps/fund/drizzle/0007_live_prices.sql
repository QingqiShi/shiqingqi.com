-- Today's latest price is kept as a provisional close (2026-12-05) until the daily price job writes the final one.
-- Every row stored so far is final. The code of the deployment before this one inserts without the column, so it
-- keeps working while this deployment builds.
ALTER TABLE "daily_bars" ADD COLUMN "provisional" boolean DEFAULT false NOT NULL;