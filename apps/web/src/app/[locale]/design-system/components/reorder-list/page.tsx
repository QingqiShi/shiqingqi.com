import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { DocPage } from "#src/design-system/doc-page.tsx";
import { ReorderListSections } from "#src/design-system/sections/components/reorder-list-sections.tsx";
import { designSystemMetadata } from "../../design-system-metadata.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale } = await props.params;
  return designSystemMetadata({
    locale: validateLocale(locale),
    path: "/design-system/components/reorder-list",
  });
}

export default function ReorderListPage() {
  return (
    <DocPage path="/design-system/components/reorder-list">
      <ReorderListSections />
    </DocPage>
  );
}
