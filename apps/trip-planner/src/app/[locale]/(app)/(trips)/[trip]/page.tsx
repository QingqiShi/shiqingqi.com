import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { signInPath } from "@tuja/server-auth/sign-in-path";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TripAssistant } from "#src/assistant/ui/trip-assistant.tsx";
import { TripLocationsProvider } from "#src/places/trip-locations-provider.tsx";
import { getSharing } from "#src/share/get-sharing.ts";
import { ShareTrip } from "#src/share/share-trip.tsx";
import { dateRangeLabel } from "#src/trip-page/date-label.ts";
import { QuickEditProvider } from "#src/trip-page/quick-edit/quick-edit-provider.tsx";
import { TripDetailsButton } from "#src/trip-page/quick-edit/trip-details-button.tsx";
import { resolveDay } from "#src/trip-page/resolve-day.ts";
import { TripPage } from "#src/trip-page/trip-page.tsx";
import { getTripWeather } from "#src/trip-page/weather/get-trip-weather.ts";
import { canEditTrip } from "#src/trips/can-edit-trip.ts";
import {
  getTrip,
  getTripLocations,
  getViewerId,
} from "#src/trips/get-trips.ts";
import { isTripId } from "#src/trips/is-trip-id.ts";
import { digest } from "#src/trips/ops/digest.ts";

// "Current day" depends on the wall clock, so render per-request.
export const dynamic = "force-dynamic";

interface TripRouteProps {
  params: Promise<{ locale: string; trip: string }>;
}

export async function generateMetadata({
  params,
}: TripRouteProps): Promise<Metadata> {
  const { locale, trip: id } = await params;
  const trip = (await getTrip(id))?.trip;
  if (!trip) return {};
  const withSubtitle = t({
    en: "{dates}. {subtitle}: the plan for each day, with places, food and lodging.",
    zh: "{dates}{subtitle}：每日安排、景点、餐厅与住宿。",
  });
  const withoutSubtitle = t({
    en: "{dates}: the plan for each day, with places, food and lodging.",
    zh: "{dates}：每日安排、景点、餐厅与住宿。",
  });
  return {
    title: trip.title,
    description: (trip.subtitle ? withSubtitle : withoutSubtitle)
      .replace("{dates}", dateRangeLabel(trip.days, validateLocale(locale)))
      .replace("{subtitle}", trip.subtitle ?? ""),
  };
}

export default async function TripRoute({ params }: TripRouteProps) {
  const { locale, trip: id } = await params;
  if (!isTripId(id)) notFound();
  const viewed = await getTrip(id);
  if (!viewed) {
    // A trip that does not exist and a trip that the viewer cannot see get
    // the same answer, so that the page does not reveal which trips exist.
    if ((await getViewerId()) === null) {
      redirect(signInPath(validateLocale(locale), `/${id}`));
    }
    notFound();
  }
  const { trip } = viewed;
  const viewerId = await getViewerId();
  const sharing =
    viewed.role === "owner" && viewerId !== null
      ? await getSharing(viewerId, viewed.id)
      : null;

  // force-dynamic page: this runs on each request, so `new Date()` is the time of the request.
  const serverToday = resolveDay(new Date(), trip.days, trip.timeZone);
  const [weatherByDay, locations] = await Promise.all([
    // Live forecast for the days within Open-Meteo's horizon; cached server-side.
    getTripWeather(trip),
    getTripLocations(viewed.id, trip),
  ]);

  const canEdit = canEditTrip(viewed.role);
  const page = (
    <TripPage
      tripId={viewed.id}
      trip={trip}
      serverToday={serverToday}
      weatherByDay={weatherByDay}
      actions={
        <>
          {sharing ? (
            <ShareTrip
              tripId={viewed.id}
              members={sharing.members}
              invites={sharing.invites.map((invite) => ({
                id: invite.id,
                expiresAt: invite.expiresAt.toISOString(),
              }))}
            />
          ) : null}
          <TripDetailsButton />
        </>
      }
    />
  );
  return (
    <TripLocationsProvider key={viewed.id} locations={locations}>
      {canEdit ? (
        <TripAssistant tripId={viewed.id} version={digest(trip)}>
          <QuickEditProvider
            key={viewed.id}
            tripId={viewed.id}
            trip={trip}
            isOwner={viewed.role === "owner"}
          >
            {page}
          </QuickEditProvider>
        </TripAssistant>
      ) : (
        page
      )}
    </TripLocationsProvider>
  );
}
