import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { specimenLayout } from "./specimen.stylex.ts";

/**
 * Two of the seven `intent` values (`default` and six others). Showing all
 * seven in one tile would put several hues side by side and turn the grid into
 * a swatch chart. Two read as a family, and the badge page shows the full set.
 */
export function BadgeSpecimen() {
  return (
    <div css={specimenLayout.row}>
      <Badge intent="success" icon={<CheckIcon weight="bold" />}>
        {t({ en: "Verified", zh: "已验证" })}
      </Badge>
      <Badge intent="neutral">{t({ en: "Draft", zh: "草稿" })}</Badge>
    </div>
  );
}
