import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getHistory } from "#src/history/get-history.ts";
import { requireEditableTrip } from "#src/history/require-editable-trip.ts";
import { RevisionView } from "#src/history/revision-view.tsx";
import { TripLocationsProvider } from "#src/places/trip-locations-provider.tsx";
import { resolveDay } from "#src/trip-page/resolve-day.ts";
import { canEditTrip } from "#src/trips/can-edit-trip.ts";
import { getTrip, getTripLocations } from "#src/trips/get-trips.ts";

// The revision and the newest revision are as the database has them at each request.
export const dynamic = "force-dynamic";

interface RevisionRouteProps {
  params: Promise<{ locale: string; trip: string; revision: string }>;
}

function revisionOf(text: string) {
  return /^[1-9]\d{0,8}$/.test(text) ? Number(text) : null;
}

export async function generateMetadata({
  params,
}: RevisionRouteProps): Promise<Metadata> {
  const viewed = await getTrip((await params).trip);
  if (!viewed || !canEditTrip(viewed.role)) return {};
  return {
    title: t({ en: "Old revision of {title}", zh: "{title} 的旧版本" }).replace(
      "{title}",
      viewed.trip.title,
    ),
  };
}

export default async function RevisionRoute({ params }: RevisionRouteProps) {
  const { locale, trip: id, revision: path } = await params;
  const viewed = await requireEditableTrip(
    locale,
    id,
    `/${id}/history/${path}`,
  );
  const revision = revisionOf(path);
  const read =
    revision === null ? null : await getHistory.revision(viewed.id, revision);
  const trip = read?.revision.trip;
  if (!read || !trip) notFound();
  const locations = await getTripLocations(viewed.id, trip);
  return (
    <TripLocationsProvider locations={locations}>
      <RevisionView
        tripId={viewed.id}
        timeZone={viewed.trip.timeZone}
        revision={read.revision}
        trip={trip}
        newest={read.newest}
        // force-dynamic page: the time of the request sets "today" on the trip.
        serverToday={resolveDay(new Date(), trip.days, trip.timeZone)}
        locale={validateLocale(locale)}
      />
    </TripLocationsProvider>
  );
}
