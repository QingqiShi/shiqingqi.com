import * as stylex from "@stylexjs/stylex";
import type { CodeToken } from "@tuja/ui/components/code-block";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { SpecimenReveal } from "./specimen-reveal.tsx";

/** What this instance shows, and the token it shows it with — at least one of the two. */
type SpecimenIdentity =
  { caption: string; token?: string } | { caption?: string; token: string };

type SpecimenProps = SpecimenIdentity & {
  /** The Babel plugin puts this in. Never write it by hand. */
  source?: readonly CodeToken[];
  /** StyleX overrides merged last, on the specimen cell. */
  css?: StyleProp;
  /**
   * What holds the instance on the page, such as a frame of a width the reader
   * picks. It stays out of the shown code, which is the instance alone.
   */
  decorator?: ComponentType<{ children: ReactNode }>;
  /** One instance. Put several in a layout element of their own. */
  children: ReactElement;
};

/**
 * One instance of a component, its caption, and the source that makes it. It
 * renders two siblings, the cell and then the panel, so an open snippet spans
 * the whole grid row. Without a `source`, the Code control does not appear.
 */
export function Specimen({
  caption,
  token,
  source,
  css,
  decorator: Decorator,
  children,
}: SpecimenProps) {
  return (
    <SpecimenReveal caption={caption} token={token} source={source} css={css}>
      {Decorator ? <Decorator>{children}</Decorator> : children}
    </SpecimenReveal>
  );
}

interface SpecimenGridProps {
  /** StyleX overrides merged last — widen a track, or change the gap. */
  css?: StyleProp;
  children: ReactNode;
}

/**
 * A row of specimens that wraps. Each track takes at least 220px. The flow is
 * dense so that an open panel, which spans every track, drops below a whole row
 * rather than leaving the rest of that row empty.
 */
export function SpecimenGrid({ css, children }: SpecimenGridProps) {
  return <div css={[styles.grid, css]}>{children}</div>;
}

const styles = stylex.create({
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gridAutoFlow: "dense",
    gap: rhythm.item,
  },
});
