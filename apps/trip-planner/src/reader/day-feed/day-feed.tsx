"use client";

import * as stylex from "@stylexjs/stylex";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { DiningList } from "#src/reader/dining-list.tsx";
import { MomentPlacesMap } from "#src/reader/maps/moment-places-map.tsx";
import { NavLegRow } from "#src/reader/maps/nav-leg-row.tsx";
import { PlaceRows } from "#src/reader/place-list.tsx";
import { useMomentTimeButton } from "#src/reader/quick-edit/use-moment-time-button.tsx";
import { TipCallout } from "#src/reader/tip-callout.tsx";
import { TripText } from "#src/reader/trip-text.tsx";
import { useTimeLabel } from "#src/reader/use-time-label.ts";
import type { Day, Trip } from "#src/trips/types.ts";
import { type DayMoment, buildDayFeed } from "./build-day-feed.ts";
import { ChecklistCard } from "./checklist-card.tsx";
import { FlightCard } from "./flight-card.tsx";
import { momentDomId } from "./moment-dom-id.ts";
import { SignSheetCard } from "./sign-sheet-card.tsx";

function MomentSection({
  moment,
  tripId,
  trip,
  dayIndex,
  onOpenDay,
}: {
  moment: DayMoment;
  tripId: string | null;
  trip: Trip;
  dayIndex: number;
  onOpenDay: (index: number) => void;
}) {
  const timeLabel = useTimeLabel();
  const timeButton = useMomentTimeButton(moment.id, moment.time);
  return (
    <Section
      id={momentDomId(moment.id)}
      title={timeLabel(moment.time)}
      actions={timeButton}
      look="label"
      css={styles.moment}
    >
      <div css={stack.item}>
        {moment.text === undefined ? null : (
          <Text>
            <TripText>{moment.text}</TripText>
          </Text>
        )}
        {moment.flights.map((flight) => (
          <FlightCard key={flight.id} flight={flight} />
        ))}
        {moment.checklists.map((list) => (
          <ChecklistCard key={list.id} tripId={tripId} list={list} />
        ))}
        {moment.signSheets.map((sheet) => (
          <SignSheetCard key={sheet.id} sheet={sheet} />
        ))}
        {moment.nav.length > 0 ? (
          <List>
            {moment.nav.map((leg) => (
              <NavLegRow key={leg.id} leg={leg} />
            ))}
          </List>
        ) : null}
        {moment.dining.length > 0 ? (
          <DiningList restaurants={moment.dining} />
        ) : null}
        {moment.places.length > 0 ? <PlaceRows places={moment.places} /> : null}
        {moment.placesMaps.map((map) => (
          <MomentPlacesMap
            key={map.id}
            trip={trip}
            dayIndex={dayIndex}
            momentId={moment.id}
            map={map}
            onOpenDay={onOpenDay}
          />
        ))}
        {moment.tips.map((tip) => (
          <TipCallout key={tip.id} tip={tip} />
        ))}
      </div>
    </Section>
  );
}

/**
 * The day in time order: each moment with its flights, lists, routes, places
 * to eat and go, and heads-ups.
 */
export function DayFeed({
  tripId,
  trip,
  day,
  onOpenDay,
}: {
  tripId: string | null;
  trip: Trip;
  day: Day;
  onOpenDay: (index: number) => void;
}) {
  const moments = buildDayFeed(day);
  const dayIndex = trip.days.findIndex((other) => other.id === day.id);

  return (
    <>
      {moments.map((moment) => (
        <MomentSection
          key={moment.id}
          moment={moment}
          tripId={tripId}
          trip={trip}
          dayIndex={dayIndex}
          onOpenDay={onOpenDay}
        />
      ))}
    </>
  );
}

const styles = stylex.create({
  // Clears the bar with the back link that stays at the top on a phone.
  moment: {
    scrollMarginTop: "4rem",
  },
});
