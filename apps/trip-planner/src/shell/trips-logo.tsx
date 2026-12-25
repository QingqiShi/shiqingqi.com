import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import Image from "next/image";
import logo from "#src/pwa/trips-logo.webp";

interface TripsLogoProps {
  css?: StyleProp;
}

/** The Trips mark: a camper van. `render-app-icons.mjs` in `packages/pwa-icons` renders it. */
export function TripsLogo({ css }: TripsLogoProps) {
  return <Image src={logo} alt="" unoptimized {...stylex.props(css)} />;
}
