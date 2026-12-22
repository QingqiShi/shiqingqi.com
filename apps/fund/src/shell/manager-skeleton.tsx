"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { Skeleton } from "@tuja/ui/components/skeleton";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import dynamic from "next/dynamic";
import { OfficeStage } from "#src/fund/ui/office-stage.tsx";
import { SpeechBubbleSkeleton } from "#src/fund/ui/speech-bubble.tsx";
import { StillRoom } from "#src/fund/ui/still-room.tsx";

const ROWS = 5;

function BareRoom() {
  return <StillRoom />;
}

// Every signed-in page loads this file, so the drawing loads only once the
// skeleton shows. The bare room holds its place, and stays if the load fails.
const StillOffice = dynamic<{ board: string }>(
  () =>
    import("#src/fund/ui/still-office.tsx").then(
      (mod) => mod.StillOffice,
      () => BareRoom,
    ),
  { loading: BareRoom },
);

/** The placeholder for the manager's page while it loads: the office with an empty whiteboard, over the days before. */
export function ManagerSkeleton() {
  return (
    <NavigationStack
      label={t({ en: "Loading", zh: "加载中" })}
      css={pageColumn.settings}
    >
      <div css={stack.group} aria-busy>
        <div aria-hidden>
          <OfficeStage bubble={<SpeechBubbleSkeleton />}>
            <StillOffice board="" />
          </OfficeStage>
        </div>
        <List form="plain">
          {Array.from({ length: ROWS }, (_, index) => (
            <ListRow
              key={index}
              detail={<Skeleton width="30%" height="1em" delay={index * 100} />}
            >
              <Skeleton width="80%" height="1em" delay={index * 100} />
            </ListRow>
          ))}
        </List>
      </div>
    </NavigationStack>
  );
}
