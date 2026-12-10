"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { TripText } from "#src/trip-page/trip-text.tsx";

/** Names the places that Google does not know, so that no pin is silently gone. */
export function MissingPlaces({ names }: { names: string[] }) {
  const notOnMap = t({ en: "Not on the map: ", zh: "地图上没有：" });
  const separator = t({ en: ", ", zh: "、" });
  if (names.length === 0) return null;
  return (
    <Text look="caption" tone="muted">
      {notOnMap}
      {names.map((name, index) => (
        <span key={name}>
          {index > 0 ? separator : null}
          <TripText>{name}</TripText>
        </span>
      ))}
    </Text>
  );
}
