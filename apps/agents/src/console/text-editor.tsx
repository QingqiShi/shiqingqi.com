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
  value: string;
  /** An ISO time. */
  savedAt: string;
}

function PastVersions({
  versions,
  value,
  onRestore,
}: {
  versions: readonly PastVersion[];
  value: string;
  onRestore: (value: string) => void;
}) {
  const locale = useLocale();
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
      {versions.map((version) => (
        <Section
          key={version.id}
          title={time.format(new Date(version.savedAt))}
          actions={
            version.value === value ? null : (
              <Button
                size="sm"
                onClick={() => {
                  onRestore(version.value);
                }}
              >
                {versionLabel}
              </Button>
            )
          }
        >
          {version.value === value ? (
            <Text look="bodySmall" tone="muted">
              {sameText}
            </Text>
          ) : (
            <TextDiff before={value} after={version.value} />
          )}
        </Section>
      ))}
    </div>
  );
}

/** A text of an agent in a field. A change waits as a draft until the user saves it. Under the field are its versions, when there is more than one. */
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
      {value.includes("{{") ? (
        <Text look="bodySmall" tone="muted">
          {t({
            en: "The app fills in each {{…}} when the agent runs. Keep them as they are.",
            zh: "{{…}} 是智能体运行时由程序填进去的内容，请原样保留。",
          })}
        </Text>
      ) : null}
      {versions.length < 2 ? null : (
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
              value={value}
              onRestore={setValue}
            />
          ) : null}
        </Disclosure>
      )}
    </div>
  );
}
