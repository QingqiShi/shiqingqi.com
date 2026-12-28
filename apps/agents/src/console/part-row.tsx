import { t } from "@tuja/i18n";
import { ListRow } from "@tuja/ui/components/list-row";
import type { ReactNode } from "react";

/** A row that opens a part of an agent. In place of `detail`, it says when the user switched the part off. */
export function PartRow({
  href,
  isOff = false,
  value,
  detail,
  children,
}: {
  href: string;
  isOff?: boolean;
  value?: ReactNode;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <ListRow
      href={href}
      value={value}
      wrap
      detail={isOff ? t({ en: "Off", zh: "已停用" }) : detail}
    >
      {children}
    </ListRow>
  );
}
