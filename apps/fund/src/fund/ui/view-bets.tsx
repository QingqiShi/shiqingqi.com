"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import type { HeldView } from "../views/load-research.ts";
import { PathRow } from "./path-row.tsx";
import { repeatedHoldings } from "./repeated-holdings.ts";
import { OutcomeBadge } from "./scenario-stats.tsx";
import { viewPagePath } from "./view-page-path.ts";
import { ViewStake } from "./view-stake.tsx";
import { ViewTitle } from "./view-title.tsx";

const styles = stylex.create({
  // The padding of the first view is not a part of the gap under the page's title.
  views: { marginBlockStart: `calc(-1 * ${rhythm.item})` },
  view: { paddingBlock: space._4 },
});

/** The manager's views as statements, each with what the fund has on it, and each a link to its page. */
export function ViewBets({ views }: { views: readonly HeldView[] }) {
  const repeated = repeatedHoldings(views);
  return (
    <List
      form="plain"
      aria-label={t({ en: "The manager's views", zh: "经理的大判断" })}
      css={styles.views}
    >
      {views.map((view, index) => (
        <PathRow
          key={view.id}
          path={viewPagePath(view.name)}
          caret={false}
          css={styles.view}
        >
          <span css={stack.item}>
            <span css={typeRole.h1}>
              <ViewTitle name={view.name} title={view.title} />
            </span>
            <ViewStake
              holdings={view.holdings}
              confidence={view.confidence}
              repeated={repeated[index]}
            />
            {view.outcome === null ? null : (
              <span>
                <OutcomeBadge outcome={{ result: view.outcome }} />
              </span>
            )}
          </span>
        </PathRow>
      ))}
    </List>
  );
}
