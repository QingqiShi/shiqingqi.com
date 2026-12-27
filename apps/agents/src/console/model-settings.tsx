import type { HarnessChoice, Label } from "@tuja/agent-harness/types";
import { valueOf } from "@tuja/agent-harness/value-of";
import { SettingList } from "@tuja/ui/components/setting-list";
import { ChoiceRow } from "./choice-row.tsx";
import { editablePart } from "./editable-part.ts";
import type { OpenedAgent } from "./open-agent.ts";

const MODEL: Label = { en: "Model", zh: "模型" };
const EFFORT: Label = { en: "Effort", zh: "思考强度" };

/** The model and the effort of an agent, or of the sub-agent `of`. */
export function ModelSettings({
  opened: { agent, values },
  model,
  effort,
  of,
}: {
  opened: OpenedAgent;
  model: HarnessChoice;
  effort?: HarnessChoice;
  of?: Label;
}) {
  const partOf = ({ key, options }: HarnessChoice, title: Label) =>
    editablePart(agent, {
      key,
      current: options.length === 1 ? options[0] : valueOf(values, key),
      title: of
        ? { en: `${of.en}: ${title.en}`, zh: `${of.zh}：${title.zh}` }
        : title,
    });
  return (
    <SettingList>
      <ChoiceRow
        part={partOf(model, MODEL)}
        label={MODEL}
        options={model.options}
      />
      {effort ? (
        <ChoiceRow
          part={partOf(effort, EFFORT)}
          label={EFFORT}
          options={effort.options}
        />
      ) : null}
    </SettingList>
  );
}
