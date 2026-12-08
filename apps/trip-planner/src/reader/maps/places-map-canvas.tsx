"use client";

import * as stylex from "@stylexjs/stylex";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useRef, type ReactNode } from "react";
import type { LatLng } from "#src/places/types.ts";
import {
  GAP_PX,
  GOOGLE_FOOTER_PX,
  GoogleMap,
  NO_POI_LABELS,
} from "./google-map.tsx";
import { PinOnMap } from "./pin-on-map.tsx";
import type { MapPin } from "./trip-pin-sources.ts";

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
 * portal, and a card over its lower edge. The first view fits `focus`, and a
 * new `focusKey` fits it again; later pins join the map as it is.
 */
export function PlacesMapCanvas({
  pins,
  focus,
  focusKey,
  maxZoom,
  selectedQuery,
  renderPin,
  card,
  onMapPress,
}: {
  pins: MapPin[];
  focus: MapPin[];
  focusKey: string;
  maxZoom?: number;
  selectedQuery: string | null;
  renderPin: (pin: MapPin, isSelected: boolean) => ReactNode;
  card: ReactNode;
  onMapPress: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);

  const keepAboveCard = (
    map: google.maps.Map,
    pin: Element,
    location: LatLng,
  ) => {
    const cardBox = cardRef.current;
    if (!cardBox) return;
    if (!map.getBounds()?.contains(location)) {
      map.setCenter(location);
      return;
    }
    const overlap =
      pin.getBoundingClientRect().bottom +
      GAP_PX -
      cardBox.getBoundingClientRect().top;
    if (overlap > 0) map.panBy(0, overlap);
  };

  return (
    <div css={absoluteFill.all}>
      <GoogleMap
        points={focus.map((pin) => pin.location)}
        pointsKey={focusKey}
        maxZoom={maxZoom}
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
                isSelected={isSelected}
                onSelected={(element) => {
                  keepAboveCard(map, element, pin.location);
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
