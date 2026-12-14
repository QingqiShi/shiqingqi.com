"use client";

import { Disclosure } from "@tuja/ui/components/disclosure";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { ReactNode } from "react";
import { firstLine } from "./first-line.ts";

/** The most characters of a one-line note that the row shows whole. */
const SHORT_NOTE = 40;

/**
 * A note that the user wrote, as a row of a list. A note of one short line
 * shows whole. A longer note shows its first line, and the whole note under
 * a Disclosure named `summary`. `more` goes under that Disclosure too.
 */
export function NoteRow({
  body,
  summary,
  detail,
  trailing,
  more,
}: {
  body: string;
  summary: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
  more?: ReactNode;
}) {
  const head = firstLine(body);
  const whole = head === body.trim() && head.length <= SHORT_NOTE;
  return (
    <ListRow
      wrap={whole}
      detail={detail}
      trailing={trailing}
      below={
        whole && more === undefined ? undefined : (
          <Disclosure summary={summary}>
            <div css={stack.text}>
              {whole ? null : (
                <Text as="p" look="bodySmall" measure="none" verbatim>
                  {body}
                </Text>
              )}
              {more}
            </div>
          </Disclosure>
        )
      }
    >
      {head}
    </ListRow>
  );
}
