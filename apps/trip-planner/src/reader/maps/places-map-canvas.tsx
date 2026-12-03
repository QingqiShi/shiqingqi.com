"use client";

import * as stylex from "@stylexjs/stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useRef, type ReactNode } from "react";
import type { MapPin } from "./day-map-view.ts";
import {
  GAP_PX,
  GOOGLE_FOOTER_PX,
  GoogleMap,
  NO_POI_LABELS,
} from "./google-map.tsx";
import { PinOnMap } from "./pin-on-map.tsx";

// Legacy styles still apply without a Map ID. They take Google's own points
// of interest, the whole transit layer and the road number shields off the
// map, so that only the trip's pins stand out; parks stay.
const QUIET_STYLES: google.maps.MapTypeStyle[] = [
  ...NO_POI_LABELS,
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  {
    featureType: "road",
    elementType: "labels.icon",
    stylers: [{ visibility: "off" }],
  },
];

/**
 * A Google map with an element on each pin, which React renders through a
 * portal, and a card over its lower edge. The first view fits the pins it
 * starts with; later pins join the map as it is.
 */
export function PlacesMapCanvas({
  pins,
  selectedQuery,
  renderPin,
  card,
  onMapPress,
}: {
  pins: MapPin[];
  selectedQuery: string | null;
  renderPin: (pin: MapPin, isSelected: boolean) => ReactNode;
  card: ReactNode;
  onMapPress: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);

  const keepAboveCard = (map: google.maps.Map, pin: Element) => {
    const cardBox = cardRef.current;
    if (!cardBox) return;
    const overlap =
      pin.getBoundingClientRect().bottom +
      GAP_PX -
      cardBox.getBoundingClientRect().top;
    if (overlap > 0) map.panBy(0, overlap);
  };

  return (
    <div css={absoluteFill.all}>
      <GoogleMap
        points={pins.map((pin) => pin.location)}
        mapStyles={QUIET_STYLES}
        onPress={onMapPress}
      >
        {(map) =>
          pins.map((pin) => {
            const isSelected = pin.query === selectedQuery;
            return (
              <PinOnMap
                key={`${pin.query}@${String(pin.location.lat)},${String(pin.location.lng)}`}
                map={map}
                location={pin.location}
                layer={isSelected ? 3 : pin.isToday ? 2 : 1}
                isSelected={isSelected}
                onSelected={(element) => {
                  keepAboveCard(map, element);
                }}
              >
                {renderPin(pin, isSelected)}
              </PinOnMap>
            );
          })
        }
      </GoogleMap>
      {card ? (
        <div
          ref={cardRef}
          css={[
            styles.card,
            styles.above(`${String(GOOGLE_FOOTER_PX + GAP_PX)}px`),
          ]}
        >
          {card}
        </div>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  card: {
    position: "absolute",
    insetInline: space._1,
    maxInlineSize: "24rem",
  },
  above: (insetBlockEnd: string) => ({ insetBlockEnd }),
});
