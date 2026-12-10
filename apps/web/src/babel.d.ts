// Global JSX augmentation for the `css` prop. `@stylexjs/babel-plugin`
// (configured with `sxPropName: "css"`) rewrites `css={...}` on host elements
// into `stylex.props(...)` at build time, and this declaration makes
// `<div css={styles.x} />` type-check. Only `HTMLAttributes` and
// `SVGAttributes` are augmented, because the transform touches only lowercase
// host elements. A component takes part by declaring its own
// `css?: StyleProp` and composing it into its root. The declaration reuses the
// `StyleProp` type that `@tuja/ui` components declare for their own `css`
// prop, so the app's host-element `css` and the component `css` prop share
// one contract.
import type { StyleProp } from "@tuja/ui/types";

declare module "react" {
  interface HTMLAttributes<T> {
    css?: StyleProp;
  }
  interface SVGAttributes<T> {
    css?: StyleProp;
  }
}
