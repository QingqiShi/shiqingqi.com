"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { useResolvedTheme } from "@tuja/ui/hooks/use-resolved-theme";
import { blue } from "@tuja/ui/palette/blue.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useOnline } from "#src/trips/save/use-online.ts";
import type { TravelMode } from "#src/trips/types.ts";
import type { LatLng } from "./day-map-view.ts";
import { GoogleMap, NO_POI_LABELS } from "./google-map.tsx";
import { googleMapsEmbedDirectionsUrl } from "./google-maps-embed-directions-url.ts";
import { googleMapsEmbedPlaceUrl } from "./google-maps-embed-place-url.ts";
import { useGoogleMapsFailed } from "./load-google-maps.ts";
import { mapBox } from "./map-box.stylex.ts";
import { MapEmbed } from "./map-embed.tsx";
import { PinOnMap } from "./pin-on-map.tsx";
import {
  requestPlaceLookups,
  usePlaceStatusOf,
} from "./request-place-lookups.ts";
import { requestRoute, type Route } from "./request-route.ts";
import { RoutePin } from "./route-pin.tsx";
import { useIsNear } from "./use-is-near.ts";

const LINE = {
  light: { line: blue._40, casing: blue._100 },
  dark: { line: blue._60, casing: blue._20 },
};

function RouteLine({
  map,
  path,
  theme,
}: {
  map: google.maps.Map;
  path: LatLng[];
  theme: "light" | "dark";
}) {
  useEffect(() => {
    const { line, casing } = LINE[theme];
    const lines = [
      new google.maps.Polyline({
        map,
        path,
        strokeColor: casing,
        strokeWeight: 8,
        zIndex: 1,
        clickable: false,
      }),
      new google.maps.Polyline({
        map,
        path,
        strokeColor: line,
        strokeWeight: 5,
        zIndex: 2,
        clickable: false,
      }),
    ];
    return () => {
      for (const drawn of lines) drawn.setMap(null);
    };
  }, [map, path, theme]);
  return null;
}

/** The Embed API wants one place, or a route that starts somewhere. */
function embedSrcOf(stops: string[], mode: TravelMode) {
  const [origin, ...rest] = stops;
  const destination = rest.at(-1);
  return destination === undefined
    ? googleMapsEmbedPlaceUrl(origin)
    : googleMapsEmbedDirectionsUrl({
        origin,
        destination,
        waypoints: rest.slice(0, -1),
        mode,
      });
}

type RouteAnswer =
  | { key: string; kind: "answered"; route: Route | null }
  | { key: string; kind: "failed" };

/**
 * A map of the stops, with the route through them when there is more than
 * one. It is Google's Maps JavaScript API and not the Embed API, which has no
 * dark colours. Nothing loads from Google until it is about a screen away.
 * Google's embed shows instead when the JavaScript API or a route fails.
 */
export function RouteMap({
  stops,
  mode = "driving",
  title,
  showsSummary = true,
}: {
  stops: string[];
  mode?: TravelMode;
  title: string;
  showsSummary?: boolean;
}) {
  const online = useOnline();
  const failed = useGoogleMapsFailed();
  const theme = useResolvedTheme();
  const statusOf = usePlaceStatusOf();
  const boxRef = useRef<HTMLDivElement>(null);
  const isAvailable = online && !failed;
  const isNear = useIsNear(boxRef, isAvailable);
  const [answer, setAnswer] = useState<RouteAnswer | null>(null);

  const stopsKey = JSON.stringify([mode, stops]);
  const isLocated = stops.every((stop) => statusOf(stop).kind !== "pending");
  const locationOf = (stop: string): LatLng | null => {
    const status = statusOf(stop);
    return status.kind === "found"
      ? { lat: status.place.lat, lng: status.place.lng }
      : null;
  };

  const lookUpStops = useEffectEvent(() => {
    requestPlaceLookups(stops);
  });
  useEffect(() => {
    if (isNear && isAvailable) lookUpStops();
  }, [isNear, isAvailable, stopsKey]);

  const askRoute = useEffectEvent(() =>
    requestRoute(
      stops.map((stop) => locationOf(stop) ?? stop),
      mode,
    ),
  );
  const asksRoute = isNear && isAvailable && isLocated && stops.length > 1;
  useEffect(() => {
    if (!asksRoute) return;
    let isCurrent = true;
    askRoute().then(
      (route) => {
        if (isCurrent) setAnswer({ key: stopsKey, kind: "answered", route });
      },
      () => {
        if (isCurrent) setAnswer({ key: stopsKey, kind: "failed" });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [asksRoute, stopsKey]);

  const notFound = t({
    en: "Google Maps found no route.",
    zh: "Google 地图没有找到路线。",
  });
  const needsNetwork = t({
    en: "The map needs a connection.",
    zh: "联网后才能显示地图。",
  });

  const current = answer?.key === stopsKey ? answer : null;
  if (failed || current?.kind === "failed") {
    return online ? (
      <MapEmbed src={embedSrcOf(stops, mode)} title={title} />
    ) : (
      <Text look="caption" tone="muted">
        {needsNetwork}
      </Text>
    );
  }

  const route = current?.kind === "answered" ? current.route : null;
  const isReady =
    isNear && isLocated && (stops.length === 1 || current !== null);
  // A round trip ends where it starts, which is one pin.
  const uniqueStops = [...new Set(stops)];
  const pins = uniqueStops.flatMap((stop, index) => {
    const end =
      index === 0
        ? route?.path.at(0)
        : stop === stops.at(-1)
          ? route?.path.at(-1)
          : undefined;
    const location = locationOf(stop) ?? end;
    return location ? [{ stop, location, label: String(index + 1) }] : [];
  });
  const points = [...pins.map((pin) => pin.location), ...(route?.path ?? [])];
  const isLost =
    isReady && (points.length === 0 || (stops.length > 1 && !route));

  return (
    <div css={[stack.tight, styles.root]}>
      {isReady && points.length === 0 ? null : (
        <div
          ref={boxRef}
          role="group"
          aria-label={title}
          css={[mapBox.base, mapBox.canvas, corner.radius_3]}
        >
          {isReady ? (
            <GoogleMap key={stopsKey} points={points} mapStyles={NO_POI_LABELS}>
              {(map) => (
                <>
                  {route ? (
                    <RouteLine map={map} path={route.path} theme={theme} />
                  ) : null}
                  {pins.map((pin) => (
                    <PinOnMap
                      key={pin.stop}
                      map={map}
                      location={pin.location}
                      layer={1}
                    >
                      <RoutePin name={pin.stop} label={pin.label} />
                    </PinOnMap>
                  ))}
                </>
              )}
            </GoogleMap>
          ) : null}
        </div>
      )}
      {showsSummary && route?.summary ? (
        <Text look="caption" tone="muted">
          {route.summary}
        </Text>
      ) : isLost ? (
        <Text look="caption" tone="muted">
          {notFound}
        </Text>
      ) : !online && !isReady ? (
        <Text look="caption" tone="muted">
          {needsNetwork}
        </Text>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  // The slot under a row of a list is as wide as its content, and a map has none.
  root: {
    inlineSize: "100%",
  },
});
