"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createPinOverlay } from "./create-pin-overlay.ts";
import type { LatLng } from "./trip-pin-sources.ts";

/** React content that stays on a point of a Google map. */
export function PinOnMap({
  map,
  location,
  isSelected = false,
  onSelected,
  children,
}: {
  map: google.maps.Map;
  location: LatLng;
  isSelected?: boolean;
  onSelected?: (pin: Element) => void;
  children: ReactNode;
}) {
  const [overlay] = useState(() => createPinOverlay(location));
  const select = useEffectEvent((pin: Element) => onSelected?.(pin));

  useEffect(() => {
    overlay.setMap(map);
    return () => {
      overlay.setMap(null);
    };
  }, [overlay, map]);

  useEffect(() => {
    overlay.setLayer(isSelected ? 2 : 1);
  }, [overlay, isSelected]);

  useEffect(() => {
    const pin = overlay.element.firstElementChild;
    if (isSelected && pin) select(pin);
  }, [overlay, isSelected]);

  return createPortal(children, overlay.element);
}
