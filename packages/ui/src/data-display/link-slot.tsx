import * as stylex from "@stylexjs/stylex";
import type { ComponentType } from "react";
import type { StyleProp } from "../types.ts";
import type { ListRowLinkProps } from "./list-row.tsx";

function PlainAnchor(props: ListRowLinkProps) {
  return <a {...props} />;
}

/** @internal */
export function LinkSlot({
  component: LinkComponent = PlainAnchor,
  look,
  ...props
}: Omit<ListRowLinkProps, "className" | "style"> & {
  component: ComponentType<ListRowLinkProps> | undefined;
  look: StyleProp;
}) {
  return <LinkComponent {...props} {...stylex.props(look)} />;
}
