import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { z } from "zod";

const inputSchema = z.object({
  properties: z.record(
    z.string(),
    z.object({
      type: z.string().optional(),
      description: z.string().optional(),
    }),
  ),
  required: z.array(z.string()).default([]),
});

/** The parameters of a tool, from the JSON Schema of its input. */
export function ToolInput({ input }: { input: unknown }) {
  const schema = inputSchema.safeParse(input).data;
  const parameters = Object.entries(schema?.properties ?? {});
  if (!schema || parameters.length === 0) return null;
  const optional = t({ en: "Optional", zh: "可选" });
  return (
    <Disclosure
      summary={t({ en: "Parameters", zh: "参数" })}
      trailing={parameters.length}
    >
      <List form="plain">
        {parameters.map(([name, { type, description }]) => (
          <ListRow
            key={name}
            wrap
            detail={description}
            value={type}
            valueDetail={schema.required.includes(name) ? undefined : optional}
          >
            {name}
          </ListRow>
        ))}
      </List>
    </Disclosure>
  );
}
