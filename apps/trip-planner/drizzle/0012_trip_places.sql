CREATE TABLE "trip_places" (
	"trip_id" uuid NOT NULL,
	"query" text NOT NULL,
	"place_id" text,
	"lat" double precision,
	"lng" double precision,
	"located_at" timestamp with time zone,
	"searched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "trip_places_trip_id_query_pk" PRIMARY KEY("trip_id","query"),
	CONSTRAINT "trip_places_location_whole" CHECK (("trip_places"."lat" is null) = ("trip_places"."lng" is null) and ("trip_places"."lat" is null) = ("trip_places"."located_at" is null) and ("trip_places"."lat" is null or "trip_places"."place_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "trip_places" ADD CONSTRAINT "trip_places_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_places_located_at_idx" ON "trip_places" USING btree ("located_at");--> statement-breakpoint
-- Unlike the other trip tables, `trips_app` writes these rows itself: a row
-- holds only where Google puts a place, which any member may look up again.
-- Row-level security gives it the rows of the trips that the viewer is a
-- member of, to read and to write.
GRANT SELECT, INSERT, UPDATE, DELETE ON "trip_places" TO "trips_app";--> statement-breakpoint
ALTER TABLE "trip_places" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "member_trip" ON "trip_places" AS PERMISSIVE FOR ALL TO "trips_app" USING (EXISTS (SELECT 1 FROM "trip_members" WHERE "trip_members"."trip_id" = "trip_places"."trip_id" AND "trip_members"."user_id" = public.trips_viewer_id())) WITH CHECK (EXISTS (SELECT 1 FROM "trip_members" WHERE "trip_members"."trip_id" = "trip_places"."trip_id" AND "trip_members"."user_id" = public.trips_viewer_id()));--> statement-breakpoint
-- Google lets the coordinates of a place stay for 30 days at most. A daily
-- cron calls this with no viewer, so it clears them after 29 days, and a row
-- never keeps them past 30. The place id stays, which finds them again. It
-- gives the number of rows that it cleared.
CREATE FUNCTION "public"."trips_expire_place_locations"() RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ WITH "expired" AS (UPDATE "public"."trip_places" AS "row" SET "lat" = NULL, "lng" = NULL, "located_at" = NULL WHERE "row"."located_at" <= pg_catalog.clock_timestamp() - pg_catalog.make_interval(days => 29) RETURNING 1) SELECT pg_catalog.count(*)::integer FROM "expired" $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."trips_expire_place_locations"() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."trips_expire_place_locations"() TO "trips_app";
