"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { CopyIcon } from "@phosphor-icons/react/dist/ssr/Copy";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { copyTextToClipboard } from "@tuja/ui/utils/copy-text-to-clipboard";
import { useState } from "react";

/** Text to paste somewhere else, with a button that copies all of it. */
export function CopyBlock({
  text,
  isCode = false,
}: {
  text: string;
  /** Whether the text is for a machine, such as a key, and not a sentence. */
  isCode?: boolean;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const isCopied = copied === text;
  return (
    <div css={[corner.radius_2, styles.block]}>
      <p css={[typeRole.bodySmall, styles.text, isCode ? styles.code : null]}>
        {text}
      </p>
      <Button
        size="sm"
        look="primary"
        css={styles.button}
        icon={
          isCopied ? <CheckIcon weight="bold" /> : <CopyIcon weight="bold" />
        }
        onClick={() => {
          void copyTextToClipboard(text).then((isDone) => {
            if (isDone) setCopied(text);
          });
        }}
      >
        <span aria-live="polite">
          {isCopied
            ? t({ en: "Copied", zh: "已复制" })
            : t({ en: "Copy", zh: "复制" })}
        </span>
      </Button>
    </div>
  );
}

const styles = stylex.create({
  block: {
    display: "flex",
    flexDirection: "column",
    gap: rhythm.tight,
    padding: space._3,
    backgroundColor: color.muted,
  },
  text: {
    margin: 0,
    overflowWrap: "anywhere",
  },
  code: {
    fontFamily: font.familyMono,
  },
  button: {
    alignSelf: "flex-start",
  },
});
