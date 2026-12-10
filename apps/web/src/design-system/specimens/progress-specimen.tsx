import { t } from "@tuja/i18n";
import { Progress } from "@tuja/ui/components/progress";
import { fill } from "@tuja/ui/primitives/layout.stylex";

/**
 * One part-filled bar at the thickest size. At thumbnail scale a thin track
 * would read as a `Divider`, and only the split between the fill and the rest
 * says "progress".
 */
export function ProgressSpecimen() {
  return (
    <div css={fill.inline}>
      <Progress
        value={62}
        size="lg"
        label={t({ en: "Upload progress", zh: "上传进度" })}
      />
    </div>
  );
}
