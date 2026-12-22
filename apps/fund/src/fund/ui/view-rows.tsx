"use client";

import { List } from "@tuja/ui/components/list";
import type { ViewRowView } from "../views/load-research.ts";
import { LinkRow } from "./link-row.tsx";
import { OutcomeBadge } from "./scenario-stats.tsx";
import { SureText } from "./sure-text.tsx";
import { viewPagePath } from "./view-page-path.ts";
import { ViewTitle } from "./view-title.tsx";

/** Views as rows, each a link to its page: its title, and how sure the manager is. */
export function ViewRows({ views }: { views: readonly ViewRowView[] }) {
  return (
    <List form="plain">
      {views.map((view) => (
        <LinkRow
          key={view.id}
          path={viewPagePath(view.name)}
          detail={<SureText confidence={view.confidence} />}
          trailing={
            view.outcome === null ? undefined : (
              <OutcomeBadge outcome={{ result: view.outcome }} />
            )
          }
        >
          <ViewTitle name={view.name} title={view.title} />
        </LinkRow>
      ))}
    </List>
  );
}
