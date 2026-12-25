import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import Image from "next/image";
import logo from "./fund-logo.webp";

interface FundLogoProps {
  css?: StyleProp;
}

/** The Paper Fund mark: a gold bar sealed in glass, which you can see and not touch. `render-app-icons.mjs` in `packages/pwa-icons` renders it. */
export function FundLogo({ css }: FundLogoProps) {
  return <Image src={logo} alt="" unoptimized {...stylex.props(css)} />;
}
