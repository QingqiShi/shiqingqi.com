import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import Image from "next/image";
import logo from "./assistant-logo.webp";

interface AssistantLogoProps {
  css?: StyleProp;
}

/** The Assistant mark: a desk bell. `render-app-icons.mjs` in `packages/pwa-icons` renders it. */
export function AssistantLogo({ css }: AssistantLogoProps) {
  return <Image src={logo} alt="" unoptimized {...stylex.props(css)} />;
}
