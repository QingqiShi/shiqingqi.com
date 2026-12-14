import { Text } from "@tuja/ui/components/text";

/** A figure with its muted label, both on one line: `template` holds `{figure}`. */
export function LabelledFigure({
  template,
  figure,
}: {
  template: string;
  figure: string;
}) {
  const [before = "", after = ""] = template.split("{figure}");
  return (
    <>
      <Text as="span" look="bodySmall" tone="muted" measure="none">
        {before}
      </Text>
      <Text as="span" weight="semibold">
        {figure}
      </Text>
      <Text as="span" look="bodySmall" tone="muted" measure="none">
        {after}
      </Text>
    </>
  );
}
