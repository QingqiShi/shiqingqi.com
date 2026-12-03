"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { MapTrifoldIcon } from "@phosphor-icons/react/dist/ssr/MapTrifold";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { popoverSurface } from "@tuja/ui/components/popover-surface.stylex";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { controlSize, rhythm, space } from "@tuja/ui/tokens.stylex";
import { ExternalButton } from "#src/reader/external-button.tsx";
import { TripText } from "#src/reader/trip-text.tsx";
import { useDayNumber } from "#src/reader/use-day-number.ts";
import { useTimeLabel } from "#src/reader/use-time-label.ts";
import type { Trip } from "#src/trips/types.ts";
import { CategoryIcon } from "./category-icon.tsx";
import type { MapPin, PinKind } from "./day-map-view.ts";
import { googleMapsUrl } from "./google-maps-url.ts";

/** The selected pin: what it is, which day it belongs to, and where to go from it. */
export function MapPinCard({
  trip,
  pin,
  onGoTo,
  onClose,
}: {
  trip: Trip;
  pin: MapPin;
  onGoTo: () => void;
  onClose: () => void;
}) {
  const dayNumber = useDayNumber(trip);
  const timeLabel = useTimeLabel();
  const listName: Record<PinKind, string> = {
    place: t({ en: "Places to go", zh: "想去的地方" }),
    dining: t({ en: "Places to eat", zh: "餐饮选择" }),
    lodging: t({ en: "Stay", zh: "住宿" }),
  };
  const showInDay = t({ en: "Show in the day", zh: "在本日查看" });
  const openDay = t({ en: "Open {day}", zh: "打开{day}" });
  const detail = [
    dayNumber(pin.dayIndex),
    pin.time === undefined ? listName[pin.kind] : timeLabel(pin.time),
  ].join(" · ");

  return (
    <div css={[popoverSurface.base, styles.card]}>
      <span css={[corner.radius_round, styles.plate]}>
        <CategoryIcon category={pin.category} />
      </span>
      <div css={[stack.text, styles.text]}>
        <Text weight="semibold">
          <TripText>{pin.name}</TripText>
        </Text>
        <Text look="caption" tone="muted">
          {detail}
        </Text>
      </div>
      <div css={[cluster.tight, styles.actions]}>
        <Button
          look="outline"
          size="sm"
          hideLabelOnMobile
          icon={
            pin.isToday ? (
              <ArrowDownIcon weight="bold" />
            ) : (
              <ArrowRightIcon weight="bold" />
            )
          }
          onClick={onGoTo}
        >
          {pin.isToday
            ? showInDay
            : openDay.replace("{day}", dayNumber(pin.dayIndex))}
        </Button>
        <ExternalButton
          href={googleMapsUrl(pin.query)}
          look="outline"
          hideLabelOnMobile
          icon={<MapTrifoldIcon weight="bold" />}
        >
          {t({ en: "Google Maps", zh: "Google 地图" })}
        </ExternalButton>
      </div>
      <Button
        look="ghost"
        size="sm"
        icon={<XIcon weight="bold" />}
        aria-label={t({ en: "Close", zh: "关闭" })}
        onClick={onClose}
        css={styles.close}
      />
    </div>
  );
}

// On a phone the card is one row, with the actions as icons, so that it
// covers less of a small map.
const styles = stylex.create({
  card: {
    display: "grid",
    gridTemplateColumns: {
      default: "auto minmax(0, 1fr) auto auto",
      [breakpoints.md]: "auto minmax(0, 1fr) auto",
    },
    gridTemplateAreas: {
      default: '"plate text actions close"',
      [breakpoints.md]: '"plate text close" "actions actions actions"',
    },
    alignItems: "center",
    columnGap: rhythm.tight,
    rowGap: rhythm.tight,
    padding: space._2,
  },
  plate: {
    gridArea: "plate",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    inlineSize: controlSize._8,
    blockSize: controlSize._8,
    backgroundColor: color.muted,
    fontSize: controlSize._4,
  },
  text: {
    gridArea: "text",
  },
  actions: {
    gridArea: "actions",
    flexWrap: "nowrap",
  },
  close: {
    gridArea: "close",
  },
});
