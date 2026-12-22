"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { ViewRecord } from "../decisions/load-current-views.ts";

function ChainStep({
  link,
  position,
  weakestWhy,
}: {
  link: ViewRecord["chain"][number];
  position: number;
  weakestWhy: string | null;
}) {
  return (
    <ListRow
      wrap
      leading={String(position)}
      leadingSize="sm"
      leadingShape="circle"
      extra={
        <MetaLine
          facts={[
            <Badge key="kind" size="sm" intent="neutral">
              {link.kind === "fact"
                ? t({ en: "Fact", zh: "事实" })
                : t({ en: "Judgement", zh: "判断" })}
            </Badge>,
            weakestWhy === null ? null : (
              <Badge key="weakest" size="sm" intent="warning">
                {t({ en: "Weakest link", zh: "最薄弱的一环" })}
              </Badge>
            ),
          ]}
        />
      }
      below={
        <div css={fill.inline}>
          <Disclosure
            look="inline"
            summary={
              weakestWhy === null
                ? t({ en: "Evidence", zh: "依据" })
                : t({
                    en: "Evidence, and why it may be wrong",
                    zh: "依据，以及可能出错的原因",
                  })
            }
          >
            <div css={stack.item}>
              <Text>
                <TeamText>{link.evidence}</TeamText>
              </Text>
              {weakestWhy === null ? null : (
                <Section
                  level={4}
                  title={t({ en: "Why it may be wrong", zh: "可能出错的原因" })}
                >
                  <Text>
                    <TeamText>{weakestWhy}</TeamText>
                  </Text>
                </Section>
              )}
            </div>
          </Disclosure>
        </div>
      }
    >
      <TeamText>{link.step}</TeamText>
    </ListRow>
  );
}

/** The steps of cause and effect that a view rests on, each with its evidence one press away, and the weakest one marked. */
export function ViewChain({
  chain,
  weakestLink,
}: Pick<ViewRecord, "chain" | "weakestLink">) {
  return (
    <List form="plain">
      {chain.map((link, index) => (
        <ChainStep
          key={link.step}
          link={link}
          position={index + 1}
          weakestWhy={index + 1 === weakestLink.step ? weakestLink.why : null}
        />
      ))}
    </List>
  );
}
