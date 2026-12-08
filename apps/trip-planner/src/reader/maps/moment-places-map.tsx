"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { useRef, useState } from "react";
import { usePlaceStatusOf } from "#src/places/trip-locations-provider.tsx";
import { momentDomId } from "#src/reader/day-feed/moment-dom-id.ts";
import { DAY_SECTION_IDS } from "#src/reader/day-section-ids.ts";
import { useItemChangeButton } from "#src/reader/quick-edit/use-item-change-button.tsx";
import { TripText } from "#src/reader/trip-text.tsx";
import type { PlacesMap as PlacesMapItem, Trip } from "#src/trips/types.ts";
import { googleMapsEnabled } from "./constants.ts";
import { locatePins, missingNames, uniquePins } from "./locate-pins.ts";
import { MissingPlaces } from "./missing-places.tsx";
import { placesMapSources } from "./places-map-sources.ts";
import { PlacesMap } from "./places-map.tsx";
import type { MapPin, PinKind, PinSource } from "./trip-pin-sources.ts";
import { useIsNear } from "./use-is-near.ts";
import { usePlacesMapAvailable } from "./use-places-map-available.ts";

const SECTION_OF_KIND = {
  place: DAY_SECTION_IDS.places,
  dining: DAY_SECTION_IDS.dining,
  lodging: DAY_SECTION_IDS.lodging,
} satisfies Record<PinKind, string>;

/** Close enough to tell apart the halls of one temple. */
const MAX_ZOOM = 17;

/** A map at a time of the day, of the places that a person put on it. */
export function MomentPlacesMap({
  trip,
  dayIndex,
  momentId,
  map,
  onOpenDay,
}: {
  trip: Trip;
  dayIndex: number;
  momentId: string;
  map: PlacesMapItem & { id: string };
  onOpenDay: (index: number) => void;
}) {
  const changeButton = useItemChangeButton(map.id, map.label);
  const isAvailable = usePlacesMapAvailable();
  const sources = placesMapSources(trip, dayIndex, map.placeIds);
  const offline = t({
    en: "The map needs a connection.",
    zh: "地图需要联网。",
  });
  const empty = t({
    en: "The places on this map are no longer in the trip.",
    zh: "这张地图上的地点已不在行程里。",
  });

  if (!googleMapsEnabled) return null;
  return (
    <div css={stack.tight}>
      <div css={row.tight}>
        <div css={styles.label}>
          <Text weight="semibold">
            <TripText>{map.label}</TripText>
          </Text>
        </div>
        {changeButton}
      </div>
      {sources.length > 0 && isAvailable ? (
        <MapOfSources
          trip={trip}
          dayIndex={dayIndex}
          momentId={momentId}
          sources={sources}
          onOpenDay={onOpenDay}
        />
      ) : (
        <Text look="caption" tone="muted">
          {sources.length > 0 ? offline : empty}
        </Text>
      )}
    </div>
  );
}

function MapOfSources({
  trip,
  dayIndex,
  momentId,
  sources,
  onOpenDay,
}: {
  trip: Trip;
  dayIndex: number;
  momentId: string;
  sources: PinSource[];
  onOpenDay: (index: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const isNear = useIsNear(boxRef, true);
  const statusOf = usePlaceStatusOf();
  const [selectedQuery, setSelectedQuery] = useState<string | null>(null);
  const pins = uniquePins(locatePins(sources, statusOf));

  const openPin = (pin: MapPin) => {
    if (pin.dayIndex !== dayIndex) {
      onOpenDay(pin.dayIndex);
      return;
    }
    const id = pin.momentId
      ? momentDomId(pin.momentId)
      : SECTION_OF_KIND[pin.kind];
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={boxRef} css={stack.tight}>
      {pins.length === 0 ? null : (
        <PlacesMap
          trip={trip}
          pins={pins}
          focus={pins}
          focusKey={pins.map((pin) => pin.query).join("\n")}
          maxZoom={MAX_ZOOM}
          isReady={isNear}
          standsAt={{ dayIndex, momentId }}
          selectedQuery={selectedQuery}
          onSelect={setSelectedQuery}
          onOpenPin={openPin}
        />
      )}
      <MissingPlaces names={missingNames(sources, statusOf)} />
    </div>
  );
}

const styles = stylex.create({
  label: { flexGrow: 1, minInlineSize: 0 },
});
