import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import Image from "next/image";
import logo from "./agents-logo.webp";

interface AgentsLogoProps {
  css?: StyleProp;
}

/** The Agents mark: a robot. `render-app-icons.mjs` in `packages/pwa-icons` renders it. */
export function AgentsLogo({ css }: AgentsLogoProps) {
  return <Image src={logo} alt="" unoptimized {...stylex.props(css)} />;
}
