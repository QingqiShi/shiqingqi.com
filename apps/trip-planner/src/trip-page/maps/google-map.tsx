"use client";

import { useResolvedTheme } from "@tuja/ui/hooks/use-resolved-theme";
import { absoluteFill } from "@tuja/ui/primitives/layout.stylex";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { LatLng } from "#src/places/types.ts";
import { loadGoogleMaps } from "./load-google-maps.ts";

const DEFAULT_MAX_ZOOM = 15;
/** Half the width of a pin, which is 2rem. */
const HALF_PIN_PX = 16;
export const GAP_PX = 8;
/** The row with Google's logo and terms along the lower edge, which must stay visible. */
export const GOOGLE_FOOTER_PX = 26;
/** The zoom buttons at the top right, with Google's margin. */
const ZOOM_CONTROL_PX = 50;

/** Hides the labels of Google's own points of interest. */
export const NO_POI_LABELS: google.maps.MapTypeStyle[] = [
  {
    featureType: "poi",
    elementType: "labels",
    stylers: [{ visibility: "off" }],
  },
];

const hasFinePointer = () => window.matchMedia("(pointer: fine)").matches;

/** Fits the map to the points, with room so that each pin shows whole and clear of Google's controls. */
function fitToPoints(map: google.maps.Map, points: LatLng[], maxZoom: number) {
  const bounds = new google.maps.LatLngBounds();
  for (const point of points) bounds.extend(point);
  const edge = HALF_PIN_PX + GAP_PX;
  map.fitBounds(bounds, {
    top: edge,
    left: edge,
    right: hasFinePointer() ? ZOOM_CONTROL_PX + edge : edge,
    bottom: GOOGLE_FOOTER_PX + edge,
  });
  google.maps.event.addListenerOnce(map, "idle", () => {
    if ((map.getZoom() ?? 0) > maxZoom) map.setZoom(maxZoom);
  });
}

interface GoogleMapProps {
  points: LatLng[];
  /** A new key fits the map to the points again. */
  pointsKey?: string;
  maxZoom?: number;
  mapStyles: google.maps.MapTypeStyle[];
  onPress?: () => void;
  children: (map: google.maps.Map) => ReactNode;
}

/**
 * A Google map that fills its box, in the colours of the theme, and first fits
 * `points`. `children` receives the map once it exists. Google applies the
 * colours only when it creates the map, so a new theme creates a new map.
 */
export function GoogleMap(props: GoogleMapProps) {
  const theme = useResolvedTheme();
  return <ThemedGoogleMap key={theme} theme={theme} {...props} />;
}

function ThemedGoogleMap({
  theme,
  points,
  pointsKey,
  maxZoom = DEFAULT_MAX_ZOOM,
  mapStyles,
  onPress,
  children,
}: GoogleMapProps & { theme: "light" | "dark" }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);

  const fittedKeyRef = useRef<string | undefined>(undefined);

  const fit = useEffectEvent((target: google.maps.Map) => {
    fittedKeyRef.current = pointsKey;
    fitToPoints(target, points, maxZoom);
  });
  const createMap = useEffectEvent((element: HTMLElement) => {
    return new google.maps.Map(element, {
      center: { lat: 0, lng: 0 },
      zoom: 2,
      disableDefaultUI: true,
      zoomControl: hasFinePointer(),
      zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_TOP },
      clickableIcons: false,
      gestureHandling: "cooperative",
      isFractionalZoomEnabled: true,
      colorScheme: theme === "dark" ? "DARK" : "LIGHT",
      styles: mapStyles,
    });
  });
  const pressMap = useEffectEvent(() => onPress?.());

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
      fit(created);
      setMap(created);
    })().catch(() => undefined);
    return () => {
      unmounted.abort();
      if (created) google.maps.event.clearInstanceListeners(created);
      element.remove();
    };
  }, []);

  useEffect(() => {
    if (map && fittedKeyRef.current !== pointsKey) fit(map);
  }, [map, pointsKey]);

  return (
    <>
      <div ref={hostRef} css={absoluteFill.all} />
      {map ? children(map) : null}
    </>
  );
}
