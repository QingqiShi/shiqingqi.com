"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createPinOverlay } from "./create-pin-overlay.ts";
import type { LatLng } from "./day-map-view.ts";

/** React content that stays on a point of a Google map. */
export function PinOnMap({
  map,
  location,
  layer,
  isSelected = false,
  onSelected,
  children,
}: {
  map: google.maps.Map;
  location: LatLng;
  layer: number;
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
    overlay.setLayer(layer);
  }, [overlay, layer]);

  useEffect(() => {
    const pin = overlay.element.firstElementChild;
    if (isSelected && pin) select(pin);
  }, [overlay, isSelected]);

  return createPortal(children, overlay.element);
}
