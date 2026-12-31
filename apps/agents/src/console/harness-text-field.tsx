import type { HarnessText, Label } from "@tuja/agent-harness/types";
import { valueOf } from "@tuja/agent-harness/value-of";
import { Section } from "@tuja/ui/components/section";
import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { inProject } from "#src/projects/in-project.ts";
import { valueHistory } from "#src/values/value-history.ts";
import { editablePart } from "./editable-part.ts";
import type { OpenedAgent } from "./open-agent.ts";
import { TextEditor } from "./text-editor.tsx";

/** A text of an agent: an editor with its earlier versions, or the reason why the user cannot edit it. */
export async function HarnessTextField({
  opened: { projectId, agent, values, locale },
  text: { key, fixed },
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
      <Section title={label ?? title[locale]} description={fixed[locale]} />
    );
  }
  const versions = await inProject(getAgentsDb(), projectId, (scope) =>
    valueHistory(scope, agent.id, key),
  );
  return (
    <TextEditor
      part={editablePart(agent, { key, title, current: valueOf(values, key) })}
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
