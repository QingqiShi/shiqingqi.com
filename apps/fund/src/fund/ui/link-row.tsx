"use client";

import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import type { ReactNode } from "react";

/** A row that opens a page of the app: `path` has no locale. */
export function LinkRow({
  path,
  detail,
  extra,
  value,
  valueDetail,
  trailing,
  children,
}: {
  path: string;
  detail?: ReactNode;
  extra?: ReactNode;
  value?: ReactNode;
  valueDetail?: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListRow
      wrap
      linkComponent={RouterLink}
      href={getLocalePath(path, useLocale())}
      detail={detail}
      extra={extra}
      value={value}
      valueDetail={valueDetail}
      trailing={trailing}
    >
      <Text as="span" look="body" weight="semibold">
        {children}
      </Text>
    </ListRow>
  );
}
