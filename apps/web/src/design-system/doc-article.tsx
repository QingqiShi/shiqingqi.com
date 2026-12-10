import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import type { DesignSystemPath } from "#src/design-system/routes/types.ts";
import { DocHeader } from "./doc-header.tsx";

interface DocArticleProps {
  /**
   * The route this page is registered at. The title and the breadcrumb's
   * section both come from it, so a page cannot name itself something the sidebar
   * disagrees with.
   */
  path: DesignSystemPath;
  /** The opening paragraph of the documentation view. */
  description?: ReactNode;
  /** The view: the documentation, or the Lab. */
  children: ReactNode;
}

/**
 * A design-system entry: the header that both views of a route share, then
 * the view. A route with a Lab renders the article from its `layout.tsx`. The header
 * then stays mounted while the view switches, and the switch's indicator
 * slides between the two. A route with one view renders it from `DocPage`.
 */
export function DocArticle({ path, description, children }: DocArticleProps) {
  return (
    <article css={styles.article}>
      <DocHeader path={path} description={description} />
      {children}
    </article>
  );
}

const styles = stylex.create({
  article: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
  },
});
