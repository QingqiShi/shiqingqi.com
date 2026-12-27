#!/usr/bin/env node

import { Buffer } from "node:buffer";
import path from "node:path";
import sharp from "sharp";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const objectsDir = path.resolve(import.meta.dirname, "../objects");

const MASTER_SIZE = 1024;
const CORNER = 0.225;

/** How much of the tile the longer side of the object takes. */
const FILL = {
  icon: 0.74,
  // A browser tab shows the icon at 16px, where the object needs every pixel.
  tab: 0.84,
  // Android can cut a maskable icon to the circle in its central 80%.
  maskable: 0.56,
};

const APPS = [
  {
    name: "finance",
    color: "#28442F",
    dir: "apps/finance/src/finance/pwa",
    installable: true,
  },
  {
    name: "assistant",
    color: "#1B4C50",
    dir: "apps/assistant/src/assistant/pwa",
    installable: true,
  },
  {
    name: "trips",
    color: "#263C6B",
    dir: "apps/trip-planner/src/pwa",
    installable: true,
  },
  { name: "fund", color: "#443350", dir: "apps/fund/src/pwa" },
  { name: "buddy", color: "#7A4431", dir: "apps/buddy/src/pwa" },
  { name: "agents", color: "#6A2A3C", dir: "apps/agents/src/pwa" },
];

function shade(hex, factor) {
  const channels = [1, 3, 5].map((start) =>
    Math.min(
      255,
      Math.round(parseInt(hex.slice(start, start + 2), 16) * factor),
    ),
  );
  return `rgb(${channels.join(",")})`;
}

const svg = (body) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${MASTER_SIZE}" height="${MASTER_SIZE}">${body}</svg>`,
  );

async function renderTile({ name, color }, fill) {
  const side = Math.round(MASTER_SIZE * fill);
  const { data: object, info } = await sharp(
    path.join(objectsDir, `${name}.webp`),
  )
    .resize(side, side, { fit: "inside" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const left = Math.round((MASTER_SIZE - info.width) / 2);
  const top = Math.round((MASTER_SIZE - info.height) / 2);

  const silhouette = await sharp(object)
    .linear([0, 0, 0, 0.5], [0, 0, 0, 0])
    .extend({
      top,
      left,
      bottom: MASTER_SIZE - top - info.height,
      right: MASTER_SIZE - left - info.width,
      background: "transparent",
    })
    .png()
    .toBuffer();
  const shadow = await sharp(silhouette)
    .blur(MASTER_SIZE * 0.028)
    .png()
    .toBuffer();

  return sharp(
    svg(
      `<linearGradient id="g" x2="0" y2="1"><stop stop-color="${shade(color, 1.18)}"/><stop offset="1" stop-color="${shade(color, 0.82)}"/></linearGradient><rect width="100%" height="100%" fill="url(#g)"/>`,
    ),
  )
    .composite([
      { input: shadow, left: 0, top: Math.round(MASTER_SIZE * 0.03) },
      { input: object, left, top },
    ])
    .png()
    .toBuffer();
}

const roundCorners = (tile) =>
  sharp(tile)
    .composite([
      {
        input: svg(
          `<rect width="100%" height="100%" rx="${MASTER_SIZE * CORNER}"/>`,
        ),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();

async function renderApp(app) {
  const [square, tab, maskable] = await Promise.all(
    [FILL.icon, FILL.tab, FILL.maskable].map((fill) => renderTile(app, fill)),
  );
  const [rounded, roundedTab] = await Promise.all(
    [square, tab].map(roundCorners),
  );

  const files = [
    ["icon-16", 16, roundedTab],
    ["icon-32", 32, roundedTab],
    ["icon-180", 180, square],
    ["icon-192", 192, square],
    ...(app.installable
      ? [
          ["icon-512", 512, square],
          ["icon-maskable-512", 512, maskable],
        ]
      : []),
  ];
  const target = (file) => path.join(repoRoot, app.dir, `${app.name}-${file}`);
  await Promise.all([
    sharp(rounded)
      .resize(192, 192)
      .webp({ quality: 92 })
      .toFile(target("logo.webp")),
    ...files.map(([suffix, size, tile]) =>
      sharp(tile)
        .resize(size, size)
        .png({ compressionLevel: 9 })
        .toFile(target(`${suffix}.png`)),
    ),
  ]);
}

await Promise.all(APPS.map(renderApp));
