"use client";

import { MapTrifoldIcon } from "@phosphor-icons/react/dist/ssr/MapTrifold";
import { WifiSlashIcon } from "@phosphor-icons/react/dist/ssr/WifiSlash";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { FilterChips } from "@tuja/ui/components/filter-chips";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import { useRef, useState } from "react";
import { usePlaceStatusOf } from "#src/places/trip-locations-provider.tsx";
import { dayDateLabel } from "#src/trip-page/date-label.ts";
import { TripText } from "#src/trip-page/trip-text.tsx";
import { useDayNumber } from "#src/trip-page/use-day-number.ts";
import { useTimeLabel } from "#src/trip-page/use-time-label.ts";
import { dayNumber } from "#src/trips/day-number.ts";
import type { Trip } from "#src/trips/types.ts";
import { CategoryIcon } from "./category-icon.tsx";
import { missingNames } from "./locate-pins.ts";
import { MissingPlaces } from "./missing-places.tsx";
import { PlacesMap } from "./places-map.tsx";
import { tripCities, type TripCity } from "./trip-cities.ts";
import { tripPinSources, type MapPin } from "./trip-pin-sources.ts";
import { usePlacesMapAvailable } from "./use-places-map-available.ts";

/** Consecutive days as a range: [2, 3, 4, 7] is "2–4, 7". */
function dayRanges(days: number[]): string {
  const ranges: [number, number][] = [];
  for (const day of days) {
    const last = ranges.at(-1);
    if (last && last[1] === day - 1) last[1] = day;
    else ranges.push([day, day]);
  }
  return ranges
    .map(([from, to]) =>
      from === to ? String(from) : `${String(from)}–${String(to)}`,
    )
    .join(", ");
}

/** The pins of a city by the day that has them first, in the order of the trip. */
function pinsByDay(city: TripCity): [number, MapPin[]][] {
  return [...Map.groupBy(city.pins, (pin) => pin.dayIndex)].toSorted(
    ([a], [b]) => a - b,
  );
}

function CityPanel({
  trip,
  city,
  onOpenDay,
}: {
  trip: Trip;
  city: TripCity;
  onOpenDay: (index: number) => void;
}) {
  const locale = useLocale();
  const dayNumberLabel = useDayNumber(trip);
  const timeLabel = useTimeLabel();
  const mapRef = useRef<HTMLDivElement>(null);
  const [selectedQuery, setSelectedQuery] = useState<string | null>(null);
  const stayLabel = t({ en: "Stay", zh: "住宿" });

  const selectFromList = (pin: MapPin) => {
    setSelectedQuery(pin.query);
    mapRef.current?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div css={styles.panel}>
      <div ref={mapRef} css={styles.mapColumn}>
        <PlacesMap
          trip={trip}
          pins={city.pins}
          focus={city.core}
          focusKey={city.key}
          selectedQuery={selectedQuery}
          onSelect={setSelectedQuery}
          onOpenPin={(pin) => {
            onOpenDay(pin.dayIndex);
          }}
          css={styles.map}
        />
      </div>
      <div css={stack.group}>
        {pinsByDay(city).map(([dayIndex, pins]) => (
          <Section
            key={dayIndex}
            title={`${dayNumberLabel(dayIndex)} · ${dayDateLabel(trip.days[dayIndex].date, locale)}`}
            look="label"
          >
            <List density="compact">
              {pins.map((pin) => (
                <ListRow
                  key={pin.query}
                  onClick={() => {
                    selectFromList(pin);
                  }}
                  aria-pressed={pin.query === selectedQuery}
                  leading={<CategoryIcon category={pin.category} />}
                  leadingShape="circle"
                  caret={false}
                  wrap
                  detail={
                    pin.kind === "lodging"
                      ? stayLabel
                      : pin.time === undefined
                        ? undefined
                        : timeLabel(pin.time)
                  }
                >
                  <TripText>{pin.name}</TripText>
                </ListRow>
              ))}
            </List>
          </Section>
        ))}
      </div>
    </div>
  );
}

/** Every place, place to eat and lodging of the trip on a map, one city at a time. */
export function TripMap({
  trip,
  todayIndex,
  cityKey,
  onCityChange,
  onOpenDay,
}: {
  trip: Trip;
  /** The day that is today, or -1 outside the trip. */
  todayIndex: number;
  /** The city that the reader chose, if any. */
  cityKey: string | null;
  onCityChange: (key: string) => void;
  onOpenDay: (index: number) => void;
}) {
  const isAvailable = usePlacesMapAvailable();
  const statusOf = usePlaceStatusOf();
  const sources = tripPinSources(trip);
  const hasPlaces = sources.some((source) => source.kind !== "lodging");
  const cities = tripCities(trip, statusOf);
  const isLocating = sources.some(
    (source) => statusOf(source.query).kind === "unlocated",
  );
  const dayNumberLabel = useDayNumber(trip);
  const daysLabel = t({ en: "Days {n}", zh: "第 {n} 天" });

  if (!isAvailable) {
    return (
      <EmptyState
        icon={<WifiSlashIcon weight="bold" />}
        title={t({ en: "The map cannot load now", zh: "地图暂时无法加载" })}
        description={t({
          en: "The map needs a connection. The days and the calendar work without one.",
          zh: "地图需要联网。每日和日历离线也能看。",
        })}
      />
    );
  }
  if (!hasPlaces) {
    return (
      <EmptyState
        icon={<MapTrifoldIcon weight="bold" />}
        title={t({ en: "No places yet", zh: "还没有地点" })}
        description={t({
          en: "Places to go and to eat will show city by city.",
          zh: "每天要去的地方和餐厅会按城市汇总。",
        })}
      />
    );
  }
  const labelOf = (city: TripCity) =>
    city.name ??
    (city.dayIndexes.length === 1
      ? dayNumberLabel(city.dayIndexes[0])
      : daysLabel.replace(
          "{n}",
          dayRanges(city.dayIndexes.map((index) => dayNumber(trip, index))),
        ));
  const current =
    cities.find((city) => city.pins.some((pin) => pin.query === cityKey)) ??
    cities.find((city) => city.dayIndexes.includes(todayIndex)) ??
    cities.at(0);

  return (
    <div css={[stack.item, styles.root]}>
      {cities.length > 1 && current ? (
        <FilterChips
          aria-label={t({ en: "City", zh: "城市" })}
          options={cities.map((city) => ({
            value: city.key,
            label: <TripText>{labelOf(city)}</TripText>,
            count: city.pins.filter((pin) => pin.kind !== "lodging").length,
          }))}
          value={current.key}
          onChange={onCityChange}
          scrollButtons={{
            startLabel: t({ en: "Earlier cities", zh: "前面的城市" }),
            endLabel: t({ en: "Later cities", zh: "后面的城市" }),
          }}
        />
      ) : null}
      {current ? (
        <CityPanel trip={trip} city={current} onOpenDay={onOpenDay} />
      ) : isLocating ? (
        <EmptyState
          icon={<MapTrifoldIcon weight="bold" />}
          title={t({
            en: "The places are not on the map yet",
            zh: "地点还没有标到地图上",
          })}
          description={t({
            en: "They are being found now. Open the trip again in a moment.",
            zh: "正在查找这些地点，稍后重新打开行程看看。",
          })}
        />
      ) : null}
      <MissingPlaces names={missingNames(sources, statusOf)} />
    </div>
  );
}

const WIDE = "@container (width >= 48rem)";

const styles = stylex.create({
  root: { containerType: "inline-size" },
  panel: {
    display: "grid",
    gap: rhythm.item,
    alignItems: "start",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [WIDE]: "minmax(0, 3fr) minmax(0, 2fr)",
    },
  },
  mapColumn: { scrollMarginBlockStart: "4rem" },
  map: { aspectRatio: "4 / 5", maxBlockSize: "70svh" },
});
