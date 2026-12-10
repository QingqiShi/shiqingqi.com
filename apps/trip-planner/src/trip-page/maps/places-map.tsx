"use client";

import { corner } from "@tuja/ui/primitives/corner.stylex";
import type { StyleProp } from "@tuja/ui/types";
import type { Trip } from "#src/trips/types.ts";
import { mapBox } from "./map-box.stylex.ts";
import { MapPinButton } from "./map-pin-button.tsx";
import { MapPinCard } from "./map-pin-card.tsx";
import { PlacesMapCanvas } from "./places-map-canvas.tsx";
import type { MapPin } from "./trip-pin-sources.ts";

/**
 * Pins on a Google map, one of which can be selected and then shows its card.
 * The box keeps its room until the map is ready.
 */
export function PlacesMap({
  trip,
  pins,
  focus,
  focusKey,
  isReady = true,
  maxZoom,
  standsAt,
  selectedQuery,
  onSelect,
  onOpenPin,
  css,
}: {
  trip: Trip;
  pins: MapPin[];
  /** The pins that the map starts on, and goes back to for a new `focusKey`. */
  focus: MapPin[];
  focusKey: string;
  /** False while the box waits for its pins. */
  isReady?: boolean;
  /** How far the map zooms in on pins that stand close together. */
  maxZoom?: number;
  /** The day and event that the map belongs to. A map of the whole trip has none. */
  standsAt?: { dayIndex: number; eventId: string };
  selectedQuery: string | null;
  onSelect: (query: string | null) => void;
  onOpenPin: (pin: MapPin) => void;
  css?: StyleProp;
}) {
  const selectedPin = pins.find((pin) => pin.query === selectedQuery);

  return (
    <div css={[mapBox.base, mapBox.canvas, corner.radius_3, css]}>
      {isReady ? (
        <PlacesMapCanvas
          pins={pins}
          focus={focus}
          focusKey={focusKey}
          maxZoom={maxZoom}
          selectedQuery={selectedQuery}
          renderPin={(pin, isSelected) => (
            <MapPinButton
              name={pin.name}
              category={pin.category}
              isSelected={isSelected}
              onPress={() => {
                onSelect(isSelected ? null : pin.query);
              }}
            />
          )}
          card={
            selectedPin ? (
              <MapPinCard
                trip={trip}
                pin={selectedPin}
                isOnCurrentDay={selectedPin.dayIndex === standsAt?.dayIndex}
                onGoTo={
                  standsAt && selectedPin.eventId === standsAt.eventId
                    ? undefined
                    : () => {
                        onOpenPin(selectedPin);
                      }
                }
                onClose={() => {
                  onSelect(null);
                }}
              />
            ) : null
          }
          onMapPress={() => {
            onSelect(null);
          }}
        />
      ) : null}
    </div>
  );
}
