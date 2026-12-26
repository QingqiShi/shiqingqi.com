"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { EditablePart } from "./editable-part.ts";
import { TextDiff } from "./text-diff.tsx";
import { useDraft } from "./use-draft.ts";

/** A saved version of a text. */
export interface PastVersion {
  id: string;
  /** Null when the user went back to the text in the code. */
  value: string | null;
  /** An ISO time. */
  savedAt: string;
}

function PastVersions({
  versions,
  original,
  value,
  onRestore,
}: {
  versions: readonly PastVersion[];
  original: string;
  value: string;
  onRestore: (value: string) => void;
}) {
  const locale = useLocale();
  const backToDefault = t({ en: "Back to the default", zh: "恢复成默认文字" });
  const versionLabel = t({ en: "Use this version", zh: "用这一版" });
  const sameText = t({
    en: "The same as the text above",
    zh: "和上面的文字相同",
  });
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <div css={stack.group}>
      {versions.map((version) => {
        const text = version.value ?? original;
        return (
          <Section
            key={version.id}
            title={time.format(new Date(version.savedAt))}
            description={version.value === null ? backToDefault : undefined}
            actions={
              text === value ? null : (
                <Button
                  size="sm"
                  onClick={() => {
                    onRestore(text);
                  }}
                >
                  {versionLabel}
                </Button>
              )
            }
          >
            {text === value ? (
              <Text look="bodySmall" tone="muted">
                {sameText}
              </Text>
            ) : (
              <TextDiff before={value} after={text} />
            )}
          </Section>
        );
      })}
    </div>
  );
}

/** A text of an agent in a field. A change waits as a draft until the user saves it. Under the field are the default text in the code, when the text differs from it, and the earlier versions. */
export function TextEditor({
  part,
  label,
  isLabelHidden = false,
  versions,
}: {
  part: EditablePart;
  label: string;
  isLabelHidden?: boolean;
  /** The newest first. */
  versions: readonly PastVersion[];
}) {
  const [value, setValue] = useDraft(part);
  const [showsVersions, setShowsVersions] = useState(false);
  return (
    <div css={stack.item}>
      <FlowBlock>
        <Textarea
          label={label}
          labelHidden={isLabelHidden}
          autoGrow
          spellCheck={false}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
      </FlowBlock>
      {value === part.original ? null : (
        <Disclosure
          summary={t({ en: "Compare with the default", zh: "和默认文字比较" })}
        >
          <div css={stack.item}>
            <TextDiff before={part.original} after={value} />
            <div>
              <Button
                size="sm"
                onClick={() => {
                  setValue(part.original);
                }}
              >
                {t({ en: "Use the default", zh: "恢复默认" })}
              </Button>
            </div>
          </div>
        </Disclosure>
      )}
      {versions.length === 0 ? null : (
        <Disclosure
          summary={t({ en: "Earlier versions", zh: "历史版本" })}
          trailing={versions.length}
          open={showsVersions}
          onOpenChange={setShowsVersions}
        >
          {/* The time is in the browser's time zone, which the server does not know. */}
          {showsVersions ? (
            <PastVersions
              versions={versions}
              original={part.original}
              value={value}
              onRestore={setValue}
            />
          ) : null}
        </Disclosure>
      )}
    </div>
  );
}
