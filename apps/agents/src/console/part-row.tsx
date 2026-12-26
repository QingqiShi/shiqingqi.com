import { t } from "@tuja/i18n";
import { ListRow } from "@tuja/ui/components/list-row";
import type { ReactNode } from "react";

/** A row that opens a part of an agent. It says when the user changed the part, or switched it off. */
export function PartRow({
  href,
  isEdited = false,
  isOff = false,
  value,
  children,
}: {
  href: string;
  isEdited?: boolean;
  isOff?: boolean;
  value?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListRow
      href={href}
      value={value}
      detail={
        isOff
          ? t({ en: "Off", zh: "已停用" })
          : isEdited
            ? t({ en: "Edited", zh: "改过" })
            : undefined
      }
    >
      {children}
    </ListRow>
  );
}
