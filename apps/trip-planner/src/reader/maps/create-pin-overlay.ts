/** An element that stays on a point of a Google map, for React to render into. */
interface PinOverlay {
  readonly element: HTMLDivElement;
  setMap: (map: google.maps.Map | null) => void;
  setLayer: (layer: number) => void;
}

let PinOverlayView:
  (new (position: google.maps.LatLngLiteral) => PinOverlay) | null = null;

export function createPinOverlay(
  position: google.maps.LatLngLiteral,
): PinOverlay {
  // `google.maps.OverlayView` exists only once the API has loaded, so the
  // class that extends it is made on first use.
  PinOverlayView ??= class extends google.maps.OverlayView {
    readonly element = document.createElement("div");
    readonly #position: google.maps.LatLngLiteral;

    constructor(position: google.maps.LatLngLiteral) {
      super();
      this.#position = position;
      this.element.style.position = "absolute";
      // Without this, a tap on a pin is also a tap on the map under it.
      google.maps.OverlayView.preventMapHitsFrom(this.element);
    }

    override onAdd() {
      this.getPanes()?.overlayMouseTarget.append(this.element);
    }

    override draw() {
      const point = this.getProjection().fromLatLngToDivPixel(this.#position);
      if (!point) return;
      this.element.style.left = `${String(point.x)}px`;
      this.element.style.top = `${String(point.y)}px`;
    }

    override onRemove() {
      this.element.remove();
    }

    setLayer(layer: number) {
      this.element.style.zIndex = String(layer);
    }
  };
  return new PinOverlayView(position);
}
