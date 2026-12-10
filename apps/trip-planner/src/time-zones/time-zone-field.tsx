"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Combobox } from "@tuja/ui/components/combobox";
import { useState } from "react";
import { timeZoneLabel } from "./time-zone-label.ts";
import { timeZoneOptions } from "./time-zone-options.ts";

/** The time zone field of a trip. The user finds a zone by searching for a city or a country. */
export function TimeZoneField({
  value,
  onChange,
  description,
}: {
  value: string;
  onChange: (timeZone: string) => void;
  /** What the zone is used for, shown under the field. */
  description: string;
}) {
  const locale = useLocale();
  const zoneLabel = timeZoneLabel(value, locale);
  // Building the list of all zones takes a slow phone longer than one frame,
  // so it waits until the user reaches the field.
  const [hasAllZones, setHasAllZones] = useState(false);
  const [isZoneKept, setIsZoneKept] = useState(false);
  const kept = t({
    en: "The time zone is still {zone}. To change it, pick a zone from the list.",
    zh: "时区仍是{zone}。要更换时区，请从列表中选择。",
  });

  return (
    <Combobox
      label={t({ en: "Time zone", zh: "时区" })}
      description={isZoneKept ? kept.replace("{zone}", zoneLabel) : description}
      options={
        hasAllZones
          ? timeZoneOptions(locale, value)
          : [{ id: value, label: zoneLabel }]
      }
      selected={value}
      onSelectedChange={onChange}
      onFocus={() => {
        setIsZoneKept(false);
        setHasAllZones(true);
      }}
      onBlur={(event) => {
        const typed = event.currentTarget.value.trim();
        setIsZoneKept(typed !== zoneLabel);
      }}
      emptyLabel={t({
        en: "No time zone matches. Search by a large city or the country, for example Tokyo or Japan.",
        zh: "没有匹配的时区。请搜索大城市或国家，例如“东京”或“日本”。",
      })}
    />
  );
}
