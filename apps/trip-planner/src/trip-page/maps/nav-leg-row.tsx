"use client";

import { CarIcon } from "@phosphor-icons/react/dist/ssr/Car";
import { MapTrifoldIcon } from "@phosphor-icons/react/dist/ssr/MapTrifold";
import { PersonSimpleWalkIcon } from "@phosphor-icons/react/dist/ssr/PersonSimpleWalk";
import { TrainSimpleIcon } from "@phosphor-icons/react/dist/ssr/TrainSimple";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { ListRow } from "@tuja/ui/components/list-row";
import type { ReactNode } from "react";
import { useState } from "react";
import { ExternalLinkIndicator } from "#src/trip-page/external-link-indicator.tsx";
import { ExternalRowLink } from "#src/trip-page/external-row-link.tsx";
import { useItemChangeButton } from "#src/trip-page/quick-edit/use-item-change-button.tsx";
import { RowNote } from "#src/trip-page/row-note.tsx";
import { TripText } from "#src/trip-page/trip-text.tsx";
import type { TravelMode } from "#src/trips/types.ts";
import type { NavLeg } from "#src/trips/types.ts";
import { googleMapsEnabled } from "./constants.ts";
import { googleMapsDirectionsUrl } from "./google-maps-directions-url.ts";
import { RouteMap } from "./route-map.tsx";

/**
 * The stops that the map and the deep-link both route through. A leg from the
 * device's current location shows its destination alone.
 */
function legStops(leg: NavLeg) {
  return leg.from ? [leg.from, ...(leg.waypoints ?? []), leg.to] : [leg.to];
}

/** One leg of the day as a row of a `List`. It opens the directions in Google
 * Maps, and it can show the route on a map in the row. */
export function NavLegRow({ leg }: { leg: NavLeg & { id: string } }) {
  const [mapOpen, setMapOpen] = useState(false);
  const changeButton = useItemChangeButton(leg.id, leg.label);
  const mapLabel = t({ en: "Map", zh: "地图" });
  const mapTitle = t({ en: "Route map", zh: "路线地图" });
  const waypoints =
    leg.waypoints && leg.waypoints.length > 0
      ? leg.waypoints.join(" · ")
      : undefined;

  return (
    <ListRow
      href={googleMapsDirectionsUrl({
        origin: leg.from,
        destination: leg.to,
        waypoints: leg.waypoints,
        mode: leg.mode,
      })}
      linkComponent={ExternalRowLink}
      leading={travelModeIcon[leg.mode ?? "driving"]}
      leadingShape="circle"
      trailing={<ExternalLinkIndicator />}
      caret={false}
      wrap
      actions={
        googleMapsEnabled ? (
          <>
            <Button
              look="ghost"
              size="sm"
              icon={<MapTrifoldIcon weight="bold" />}
              aria-pressed={mapOpen}
              onClick={() => {
                setMapOpen((open) => !open);
              }}
            >
              {mapLabel}
            </Button>
            {changeButton}
          </>
        ) : (
          changeButton
        )
      }
      below={
        waypoints || leg.note || mapOpen ? (
          <>
            {leg.note ? <RowNote>{leg.note}</RowNote> : null}
            {waypoints ? <RowNote>{waypoints}</RowNote> : null}
            {mapOpen ? (
              <RouteMap
                stops={legStops(leg)}
                mode={leg.mode}
                title={`${leg.label} · ${mapTitle}`}
              />
            ) : null}
          </>
        ) : undefined
      }
    >
      <TripText>{leg.label}</TripText>
    </ListRow>
  );
}

const travelModeIcon: Record<TravelMode, ReactNode> = {
  driving: <CarIcon weight="bold" />,
  transit: <TrainSimpleIcon weight="bold" />,
  walking: <PersonSimpleWalkIcon weight="bold" />,
};
