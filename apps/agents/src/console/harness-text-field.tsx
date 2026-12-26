import type { HarnessText, Label } from "@tuja/agent-harness/types";
import { Card } from "@tuja/ui/components/card";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { editHistory } from "#src/edits/edit-history.ts";
import { editablePart } from "./editable-part.ts";
import type { OpenedAgent } from "./open-agent.ts";
import { TextEditor } from "./text-editor.tsx";

/** A text of an agent: an editor with its earlier versions, or the text with the reason why it is fixed. */
export async function HarnessTextField({
  opened: { agent, edits, locale },
  text: { key, text, fixed },
  title,
  label,
}: {
  opened: OpenedAgent;
  text: HarnessText;
  /** The name of the text where it stands alone, such as in the list of unsaved changes. */
  title: Label;
  /** The label over the field. Without one, the heading of the page names the field. */
  label?: string;
}) {
  if (fixed) {
    return (
      <Section title={label ?? title[locale]} description={fixed[locale]}>
        {text === "" ? null : (
          <Card>
            <Text verbatim>{text}</Text>
          </Card>
        )}
      </Section>
    );
  }
  const versions = await editHistory(getAgentsDb(), agent.id, key);
  return (
    <TextEditor
      part={editablePart(agent, edits, { key, title, original: text })}
      label={label ?? title[locale]}
      isLabelHidden={label === undefined}
      versions={versions.map(({ id, value, createdAt }) => ({
        id: String(id),
        value,
        savedAt: createdAt.toISOString(),
      }))}
    />
  );
}
