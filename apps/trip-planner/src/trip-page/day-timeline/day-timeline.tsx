"use client";

import * as stylex from "@stylexjs/stylex";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { EventPlacesMap } from "#src/trip-page/maps/event-places-map.tsx";
import { NavLegRow } from "#src/trip-page/maps/nav-leg-row.tsx";
import { PlaceRows } from "#src/trip-page/place-list.tsx";
import { useEventTimeButton } from "#src/trip-page/quick-edit/use-event-time-button.tsx";
import { RestaurantList } from "#src/trip-page/restaurant-list.tsx";
import { TipCallout } from "#src/trip-page/tip-callout.tsx";
import { TripText } from "#src/trip-page/trip-text.tsx";
import { useTimeLabel } from "#src/trip-page/use-time-label.ts";
import type { Day, Trip } from "#src/trips/types.ts";
import { type DayEvent, buildDayTimeline } from "./build-day-timeline.ts";
import { ChecklistCard } from "./checklist-card.tsx";
import { eventDomId } from "./event-dom-id.ts";
import { FlightCard } from "./flight-card.tsx";
import { RoadSignGuideCard } from "./road-sign-guide-card.tsx";

function EventSection({
  event,
  tripId,
  trip,
  dayIndex,
  onOpenDay,
}: {
  event: DayEvent;
  tripId: string | null;
  trip: Trip;
  dayIndex: number;
  onOpenDay: (index: number) => void;
}) {
  const timeLabel = useTimeLabel();
  const timeButton = useEventTimeButton(event.id, event.time);
  return (
    <Section
      id={eventDomId(event.id)}
      title={timeLabel(event.time)}
      actions={timeButton}
      look="label"
      css={styles.event}
    >
      <div css={stack.item}>
        {event.text === undefined ? null : (
          <Text>
            <TripText>{event.text}</TripText>
          </Text>
        )}
        {event.flights.map((flight) => (
          <FlightCard key={flight.id} flight={flight} />
        ))}
        {event.checklists.map((list) => (
          <ChecklistCard key={list.id} tripId={tripId} list={list} />
        ))}
        {event.roadSignGuides.map((guide) => (
          <RoadSignGuideCard key={guide.id} guide={guide} />
        ))}
        {event.nav.length > 0 ? (
          <List>
            {event.nav.map((leg) => (
              <NavLegRow key={leg.id} leg={leg} />
            ))}
          </List>
        ) : null}
        {event.restaurants.length > 0 ? (
          <RestaurantList restaurants={event.restaurants} />
        ) : null}
        {event.places.length > 0 ? <PlaceRows places={event.places} /> : null}
        {event.placesMaps.map((map) => (
          <EventPlacesMap
            key={map.id}
            trip={trip}
            dayIndex={dayIndex}
            eventId={event.id}
            map={map}
            onOpenDay={onOpenDay}
          />
        ))}
        {event.tips.map((tip) => (
          <TipCallout key={tip.id} tip={tip} />
        ))}
      </div>
    </Section>
  );
}

/**
 * The day in time order: each event with its flights, lists, routes, places
 * to eat and go, and heads-ups.
 */
export function DayTimeline({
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
  const events = buildDayTimeline(day);
  const dayIndex = trip.days.findIndex((other) => other.id === day.id);

  return (
    <>
      {events.map((event) => (
        <EventSection
          key={event.id}
          event={event}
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
  event: {
    scrollMarginTop: "4rem",
  },
});
