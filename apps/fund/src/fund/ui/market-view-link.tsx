"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import type { MarketView } from "../views/load-research.ts";
import { PathRow } from "./path-row.tsx";
import { OutcomeBadge } from "./scenario-stats.tsx";
import { SmallMap } from "./small-map.tsx";
import { SureText } from "./sure-text.tsx";
import { viewPagePath } from "./view-page-path.ts";
import { ViewTitle } from "./view-title.tsx";

const styles = stylex.create({
  // The display role is set for one line of figures; a conclusion runs over several.
  title: { lineHeight: font.lineHeight_2 },
});

/** The manager's view of the whole market: its conclusion, and its map as a picture. All of it is one link to its page. */
export function MarketViewLink({ view }: { view: MarketView }) {
  return (
    <List
      form="plain"
      aria-label={t({ en: "The whole market", zh: "整个市场" })}
    >
      <PathRow path={viewPagePath(view.name)} caret={false}>
        <span css={stack.item}>
          <span css={stack.tight}>
            <span css={[typeRole.subDisplay, styles.title]}>
              <ViewTitle name={view.name} title={view.title} />
            </span>
            <Text as="span" look="bodySmall" tone="muted">
              <SureText confidence={view.confidence} />
            </Text>
            {view.outcome === null ? null : (
              <span>
                <OutcomeBadge outcome={{ result: view.outcome }} />
              </span>
            )}
          </span>
          <SmallMap {...view.map} />
        </span>
      </PathRow>
    </List>
  );
}
