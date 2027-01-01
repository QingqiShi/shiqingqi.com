/** From the darkest to the brightest light on the paper. */
type Shades = readonly string[];

export interface PaperColors {
  front: Shades;
  back: Shades;
}

const SHADES = 16;
/** Where the light comes from: above, a little from the left, before the page. */
const LIGHT = { x: -0.34, y: -0.66, z: 0.67 };

/** The shade of a side whose normal is this unit vector, with `z` out of the page. */
export function shadeOf(shades: Shades, x: number, y: number, z: number) {
  const light = Math.max(0, x * LIGHT.x + y * LIGHT.y + z * LIGHT.z);
  return shades[Math.min(Math.floor(light * shades.length), shades.length - 1)];
}

/** Takes any CSS colour, also those that only the browser can read. */
export function paperColors(color: string): PaperColors {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return { front: [color], back: [color] };
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const base = [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  const shades = (dark: number, bright: number) =>
    Array.from({ length: SHADES }, (_, i) => {
      const light = dark + ((bright - dark) * i) / (SHADES - 1);
      const mixed = base.map((channel) =>
        Math.round(
          light < 1 ? channel * light : channel + (255 - channel) * (light - 1),
        ),
      );
      return `rgb(${mixed.join(" ")})`;
    });
  return { front: shades(0.8, 1.45), back: shades(0.5, 0.92) };
}
