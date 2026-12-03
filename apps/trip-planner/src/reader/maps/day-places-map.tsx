"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { useResolvedTheme } from "@tuja/ui/hooks/use-resolved-theme";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { momentDomId } from "#src/reader/day-feed/moment-dom-id.ts";
import { DAY_SECTION_IDS } from "#src/reader/day-section-ids.ts";
import { TripText } from "#src/reader/trip-text.tsx";
import { useOnline } from "#src/trips/save/use-online.ts";
import type { Day, Trip } from "#src/trips/types.ts";
import { googleMapsEnabled } from "./constants.ts";
import {
  dayMapView,
  tripPinSources,
  type MapPin,
  type PinKind,
} from "./day-map-view.ts";
import { useGoogleMapsFailed } from "./load-google-maps.ts";
import { MapPinButton } from "./map-pin-button.tsx";
import { MapPinCard } from "./map-pin-card.tsx";
import { PlacesMapCanvas } from "./places-map-canvas.tsx";
import {
  requestPlaceLookups,
  usePlaceStatusOf,
  type PlaceStatus,
} from "./request-place-lookups.ts";

const SECTION_OF_KIND = {
  place: DAY_SECTION_IDS.places,
  dining: DAY_SECTION_IDS.dining,
  lodging: DAY_SECTION_IDS.lodging,
} satisfies Record<PinKind, string>;

const notAskedYet = (): PlaceStatus => ({ kind: "pending" });

/**
 * The places of the day on a map, with the places of the other days in the
 * same city fainter behind them. Nothing loads from Google until the section
 * is about a screen away. Once the map shows, it stays while places are
 * added or looked up again, and its pins follow them.
 */
export function DayPlacesMap({
  trip,
  day,
  onOpenDay,
}: {
  trip: Trip;
  day: Day;
  onOpenDay: (index: number) => void;
}) {
  const online = useOnline();
  const failed = useGoogleMapsFailed();
  const theme = useResolvedTheme();
  const knownStatusOf = usePlaceStatusOf();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [hasMap, setHasMap] = useState(false);
  const [selectedQuery, setSelectedQuery] = useState<string | null>(null);
  const isAvailable = googleMapsEnabled && online && !failed;

  const dayIndex = trip.days.findIndex((other) => other.id === day.id);
  const sources = tripPinSources(trip);
  const own = sources.filter((source) => source.dayIndex === dayIndex);
  const queries = [
    ...new Set([...own, ...sources].map((source) => source.query)),
  ];
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!isAvailable || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [isAvailable]);

  const lookUpQueries = useEffectEvent(() => {
    requestPlaceLookups(queries);
  });
  const queryKey = queries.join("\n");
  useEffect(() => {
    if (isNear && isAvailable) lookUpQueries();
  }, [isNear, isAvailable, queryKey]);

  const view = dayMapView(
    sources,
    isNear ? knownStatusOf : notAskedYet,
    dayIndex,
  );
  if (view.kind === "ready" && !hasMap) setHasMap(true);
  if (view.kind === "hidden" && hasMap) setHasMap(false);
  const showsMap = view.kind === "ready" || (view.kind === "waiting" && hasMap);
  const showsSection = showsMap || (view.kind === "waiting" && view.keepsRoom);
  const pins = view.kind === "hidden" ? [] : view.pins;
  const missing = showsMap ? view.missing : [];
  const selectedPin = pins.find((pin) => pin.query === selectedQuery);

  const goTo = (pin: MapPin) => {
    if (pin.dayIndex !== dayIndex) {
      onOpenDay(pin.dayIndex);
      return;
    }
    const id = pin.momentId
      ? momentDomId(pin.momentId)
      : SECTION_OF_KIND[pin.kind];
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  };

  const notOnMap = t({ en: "Not on the map: ", zh: "地图上没有：" });
  const separator = t({ en: ", ", zh: "、" });

  if (!isAvailable) return null;

  return (
    <>
      <div ref={sentinelRef} css={styles.sentinel} aria-hidden />
      {showsSection ? (
        <Section
          title={t({ en: "Map of places", zh: "地点地图" })}
          look="label"
        >
          <div css={stack.tight}>
            <div css={[styles.box, corner.radius_3]}>
              {showsMap ? (
                <PlacesMapCanvas
                  key={theme}
                  pins={pins}
                  colorScheme={theme}
                  selectedQuery={selectedPin ? selectedPin.query : null}
                  renderPin={(pin, isSelected) => (
                    <MapPinButton
                      name={pin.name}
                      category={pin.category}
                      isToday={pin.isToday}
                      isSelected={isSelected}
                      onPress={() => {
                        setSelectedQuery((current) =>
                          current === pin.query ? null : pin.query,
                        );
                      }}
                    />
                  )}
                  card={
                    selectedPin ? (
                      <MapPinCard
                        trip={trip}
                        pin={selectedPin}
                        onGoTo={() => {
                          goTo(selectedPin);
                        }}
                        onClose={() => {
                          setSelectedQuery(null);
                        }}
                      />
                    ) : null
                  }
                  onMapPress={() => {
                    setSelectedQuery(null);
                  }}
                />
              ) : null}
            </div>
            {missing.length > 0 ? (
              <Text look="caption" tone="muted">
                {notOnMap}
                {missing.map((name, index) => (
                  <span key={name}>
                    {index > 0 ? separator : null}
                    <TripText>{name}</TripText>
                  </span>
                ))}
              </Text>
            ) : null}
          </div>
        </Section>
      ) : null}
    </>
  );
}

const styles = stylex.create({
  // Out of the flow, so that it adds no gap to the column it stands in.
  sentinel: {
    position: "absolute",
    inlineSize: 0,
    blockSize: 0,
  },
  box: {
    position: "relative",
    overflow: "hidden",
    inlineSize: "100%",
    aspectRatio: "16 / 10",
    maxBlockSize: "28rem",
    backgroundColor: color.muted,
  },
});
