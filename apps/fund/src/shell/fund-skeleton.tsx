"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { Skeleton } from "@tuja/ui/components/skeleton";
import { stack } from "@tuja/ui/primitives/stack.stylex";

const ROWS = 5;

/** The placeholder for the first page while it loads: the fund's value and its line, over the holdings. */
export function FundSkeleton() {
  return (
    <NavigationStack label={t({ en: "Loading", zh: "加载中" })}>
      <div css={stack.group} aria-busy>
        <div css={stack.tight}>
          <Skeleton width="7rem" height="1rem" />
          <Skeleton width="15rem" height="3rem" />
          <Skeleton width="12rem" height="1rem" />
        </div>
        <Skeleton width="100%" height="9.5rem" />
        <List form="plain">
          {Array.from({ length: ROWS }, (_, index) => (
            <ListRow
              key={index}
              detail={<Skeleton width="50%" height="1em" delay={index * 100} />}
            >
              <Skeleton width="25%" height="1em" delay={index * 100} />
            </ListRow>
          ))}
        </List>
      </div>
    </NavigationStack>
  );
}
