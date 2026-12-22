"use client";

import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { ListRow } from "@tuja/ui/components/list-row";
import type { StyleProp } from "@tuja/ui/types";
import type { ReactNode } from "react";

export interface PathRowProps {
  /** Has no locale. */
  path: string;
  leading?: ReactNode;
  detail?: ReactNode;
  extra?: ReactNode;
  value?: ReactNode;
  valueDetail?: ReactNode;
  trailing?: ReactNode;
  below?: ReactNode;
  caret?: boolean;
  css?: StyleProp;
  children: ReactNode;
}

/** A row that opens a page of the app. */
export function PathRow({ path, css, children, ...row }: PathRowProps) {
  return (
    <ListRow
      wrap
      linkComponent={RouterLink}
      href={getLocalePath(path, useLocale())}
      css={css}
      {...row}
    >
      {children}
    </ListRow>
  );
}
