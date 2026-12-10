"use client";

import { MapTrifoldIcon } from "@phosphor-icons/react/dist/ssr/MapTrifold";
import { t } from "@tuja/i18n";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { dayNavLegs } from "#src/trip-page/day-timeline/build-day-timeline.ts";
import { ExternalButton } from "#src/trip-page/external-button.tsx";
import { TripText } from "#src/trip-page/trip-text.tsx";
import type { Day } from "#src/trips/types.ts";
import { googleMapsEnabled, MAX_ROUTE_WAYPOINTS } from "./constants.ts";
import { dayRouteMode } from "./day-route-mode.ts";
import { dayRoutePoints } from "./day-route-points.ts";
import { googleMapsDirectionsUrl } from "./google-maps-directions-url.ts";
import { RouteMap } from "./route-map.tsx";

/** The route of the whole day as one map, with the day's legs chained. */
function dayRoute(day: Day) {
  const legs = dayNavLegs(day);
  if (!googleMapsEnabled || legs.length === 0) return null;

  const points = dayRoutePoints(legs);
  const [origin] = points;
  const destination = points.at(-1);
  if (!origin || !destination) return null;

  const waypoints = points.slice(1, -1).slice(0, MAX_ROUTE_WAYPOINTS);
  // A round-trip day (origin === destination, e.g. Inverness ↔ Speyside) still
  // draws as a meaningful loop via its waypoints; only skip when there is
  // genuinely nothing to route between.
  if (origin === destination && waypoints.length === 0) return null;

  const mode = dayRouteMode(legs);
  return {
    stops: [origin, ...waypoints, destination],
    mode,
    href: googleMapsDirectionsUrl({ origin, destination, waypoints, mode }),
  };
}

/**
 * A map of the whole day in the day's main way to travel. It shows the shape
 * of the day; the map of each leg shows its exact route. Nothing shows when no
 * key is set or the day has too few stops.
 */
export function DayMap({ day }: { day: Day }) {
  const title = t({ en: "Route", zh: "本日路线" });
  const openInGoogleMaps = t({ en: "Google Maps", zh: "Google 地图" });
  const route = dayRoute(day);
  if (!route) return null;
  return (
    <Section
      title={title}
      look="label"
      actions={
        <ExternalButton
          href={route.href}
          look="ghost"
          icon={<MapTrifoldIcon weight="bold" />}
        >
          {openInGoogleMaps}
        </ExternalButton>
      }
    >
      <div css={stack.tight}>
        <RouteMap
          stops={route.stops}
          mode={route.mode}
          title={day.title ? `${day.title} · ${title}` : title}
          // A day on foot chains its stops, so nobody walks this route as one.
          showsSummary={route.mode === "driving"}
        />
        <Text look="caption" tone="muted">
          <TripText>{route.stops.join(" → ")}</TripText>
        </Text>
      </div>
    </Section>
  );
}
