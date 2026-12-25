import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import Image from "next/image";
import logo from "./buddy-logo.webp";

interface BuddyLogoProps {
  css?: StyleProp;
}

/** The Buddy mark: Miao as a sprout in a pot. `render-app-icons.mjs` in `packages/pwa-icons` renders it. */
export function BuddyLogo({ css }: BuddyLogoProps) {
  return <Image src={logo} alt="" unoptimized {...stylex.props(css)} />;
}
