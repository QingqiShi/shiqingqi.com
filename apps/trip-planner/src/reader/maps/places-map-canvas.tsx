"use client";

import * as stylex from "@stylexjs/stylex";
import { space } from "@tuja/ui/tokens.stylex";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { createPinOverlay } from "./create-pin-overlay.ts";
import type { LatLng, MapPin } from "./day-map-view.ts";
import { loadGoogleMaps } from "./load-google-maps.ts";

const MAX_FIT_ZOOM = 15;
/** Half of the pin of the day, which is 2rem across. */
const HALF_PIN_PX = 16;
const GAP_PX = 8;
/** Google's logo and terms row on the lower edge, which must stay in sight. */
const GOOGLE_FOOTER_PX = 26;
/** The zoom buttons at the top right, with Google's margin. */
const ZOOM_CONTROL_PX = 50;

// Legacy styles still apply without a Map ID. They take Google's own points
// of interest, the whole transit layer and the road number shields off the
// map, so that only the trip's pins stand out; parks stay.
const QUIET_STYLES: google.maps.MapTypeStyle[] = [
  {
    featureType: "poi",
    elementType: "labels",
    stylers: [{ visibility: "off" }],
  },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  {
    featureType: "road",
    elementType: "labels.icon",
    stylers: [{ visibility: "off" }],
  },
];

/** Fits the map to the pins, each whole and clear of Google's controls. */
function fitToPins(
  map: google.maps.Map,
  pins: MapPin[],
  hasZoomControl: boolean,
) {
  const bounds = new google.maps.LatLngBounds();
  for (const pin of pins) bounds.extend(pin.location);
  const edge = HALF_PIN_PX + GAP_PX;
  map.fitBounds(bounds, {
    top: edge,
    left: edge,
    right: hasZoomControl ? ZOOM_CONTROL_PX + edge : edge,
    bottom: GOOGLE_FOOTER_PX + edge,
  });
  google.maps.event.addListenerOnce(map, "idle", () => {
    if ((map.getZoom() ?? 0) > MAX_FIT_ZOOM) map.setZoom(MAX_FIT_ZOOM);
  });
}

function PinOnMap({
  map,
  location,
  layer,
  isSelected,
  onSelected,
  children,
}: {
  map: google.maps.Map;
  location: LatLng;
  layer: number;
  isSelected: boolean;
  onSelected: (pin: Element) => void;
  children: ReactNode;
}) {
  const [overlay] = useState(() => createPinOverlay(location));
  const select = useEffectEvent(onSelected);

  useEffect(() => {
    overlay.setMap(map);
    return () => {
      overlay.setMap(null);
    };
  }, [overlay, map]);

  useEffect(() => {
    overlay.setLayer(layer);
  }, [overlay, layer]);

  useEffect(() => {
    const pin = overlay.element.firstElementChild;
    if (isSelected && pin) select(pin);
  }, [overlay, isSelected]);

  return createPortal(children, overlay.element);
}

/**
 * A Google map with an element on each pin, which React renders through a
 * portal, and a card over its lower edge. The first view fits the pins it
 * starts with; later pins join the map as it is. The map takes its colours
 * only when it is made, so a new scheme needs a new canvas.
 */
export function PlacesMapCanvas({
  pins,
  colorScheme,
  selectedQuery,
  renderPin,
  card,
  onMapPress,
}: {
  pins: MapPin[];
  colorScheme: "light" | "dark";
  selectedQuery: string | null;
  renderPin: (pin: MapPin, isSelected: boolean) => ReactNode;
  card: ReactNode;
  onMapPress: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);

  const createMap = useEffectEvent((element: HTMLElement) => {
    const hasZoomControl = window.matchMedia("(pointer: fine)").matches;
    const created = new google.maps.Map(element, {
      center: { lat: 0, lng: 0 },
      zoom: 2,
      disableDefaultUI: true,
      zoomControl: hasZoomControl,
      zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_TOP },
      clickableIcons: false,
      gestureHandling: "cooperative",
      isFractionalZoomEnabled: true,
      colorScheme: colorScheme === "dark" ? "DARK" : "LIGHT",
      styles: QUIET_STYLES,
    });
    fitToPins(created, pins, hasZoomControl);
    return created;
  });
  const pressMap = useEffectEvent(onMapPress);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const element = document.createElement("div");
    element.style.position = "absolute";
    element.style.inset = "0";
    host.append(element);
    const unmounted = new AbortController();
    let created: google.maps.Map | undefined;
    void (async () => {
      await loadGoogleMaps();
      await Promise.all([
        google.maps.importLibrary("maps"),
        google.maps.importLibrary("core"),
      ]);
      if (unmounted.signal.aborted) return;
      created = createMap(element);
      created.addListener("click", () => {
        pressMap();
      });
      setMap(created);
    })().catch(() => undefined);
    return () => {
      unmounted.abort();
      if (created) google.maps.event.clearInstanceListeners(created);
      element.remove();
    };
  }, []);

  const keepAboveCard = (pin: Element) => {
    const cardBox = cardRef.current;
    if (!map || !cardBox) return;
    const overlap =
      pin.getBoundingClientRect().bottom +
      GAP_PX -
      cardBox.getBoundingClientRect().top;
    if (overlap > 0) map.panBy(0, overlap);
  };

  return (
    <div css={styles.fill}>
      <div ref={hostRef} css={styles.fill} />
      {map
        ? pins.map((pin) => {
            const isSelected = pin.query === selectedQuery;
            return (
              <PinOnMap
                key={`${pin.query}@${String(pin.location.lat)},${String(pin.location.lng)}`}
                map={map}
                location={pin.location}
                layer={isSelected ? 3 : pin.isToday ? 2 : 1}
                isSelected={isSelected}
                onSelected={keepAboveCard}
              >
                {renderPin(pin, isSelected)}
              </PinOnMap>
            );
          })
        : null}
      {card ? (
        <div ref={cardRef} css={styles.card}>
          {card}
        </div>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  fill: {
    position: "absolute",
    inset: 0,
  },
  card: {
    position: "absolute",
    insetInline: space._1,
    insetBlockEnd: `${String(GOOGLE_FOOTER_PX + GAP_PX)}px`,
    maxInlineSize: "24rem",
  },
});
