import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TripPage } from "#src/trip-page/trip-page.tsx";
import type { ResolvedDay, Trip } from "#src/trips/types.ts";
import { RevisionBar } from "./revision-bar.tsx";
import { savedAtLabel } from "./revision-labels.ts";
import type { TripRevision } from "./trip-history.ts";

/** One revision of a trip in the trip page, read only, under the bar that names it and restores it. */
export function RevisionView({
  tripId,
  timeZone,
  revision,
  trip,
  newest,
  serverToday,
  locale,
}: {
  tripId: string;
  /** The time zone of the trip as it is now, in which the history shows its times. */
  timeZone: string;
  revision: TripRevision;
  /** The document of `revision`. */
  trip: Trip;
  newest: TripRevision;
  serverToday: ResolvedDay;
  locale: SupportedLocale;
}) {
  return (
    <div css={stack.group}>
      <RevisionBar
        key={revision.number}
        tripId={tripId}
        revision={revision.number}
        seen={{ revision: newest.number, stamp: newest.stamp }}
        savedAt={savedAtLabel(revision.savedAt, timeZone, locale)}
        author={revision.author}
        isCurrent={revision.number === newest.number}
        tripPageHref={getLocalePath(`/${tripId}`, locale)}
        historyHref={getLocalePath(`/${tripId}/history`, locale)}
      />
      <TripPage
        tripId={null}
        trip={trip}
        serverToday={serverToday}
        weatherByDay={{}}
      />
    </div>
  );
}
