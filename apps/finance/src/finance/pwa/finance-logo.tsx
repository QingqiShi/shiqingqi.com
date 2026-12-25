import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import Image from "next/image";
import logo from "./finance-logo.webp";

interface FinanceLogoProps {
  css?: StyleProp;
}

/** The Finance mark: an abacus. `render-app-icons.mjs` in `packages/pwa-icons` renders it. */
export function FinanceLogo({ css }: FinanceLogoProps) {
  return <Image src={logo} alt="" unoptimized {...stylex.props(css)} />;
}
