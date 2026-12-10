import { t } from "@tuja/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OwnerPetPage } from "#src/owner-page/owner-pet-page.tsx";
import { getPageAccount } from "#src/server/account/get-page-account.ts";
import { getBuddyDb } from "#src/server/db/get-buddy-db.ts";
import { macStore } from "#src/server/macs/mac-store.ts";
import {
  readCachedPublicPetState,
  readOwnPetState,
} from "#src/server/read-public-pet-state.ts";

type OwnerPageProps = {
  params: Promise<{ locale: string; publicId: string }>;
};

export async function generateMetadata({
  params,
}: OwnerPageProps): Promise<Metadata> {
  const { publicId } = await params;
  return {
    title: `${t({ en: "Miao", zh: "小苗" })} · @${publicId}`,
  };
}

export default async function OwnerPage({ params }: OwnerPageProps) {
  const { publicId } = await params;
  const viewer = await getPageAccount();
  const renderedAt = new Date().getTime();
  const db = getBuddyDb();
  if (viewer?.publicId === publicId && db) {
    const [state, macs] = await Promise.all([
      readOwnPetState(publicId),
      macStore.list(db, viewer.userId),
    ]);
    if (state === null) notFound();
    return (
      <OwnerPetPage
        initialState={state}
        renderedAt={renderedAt}
        viewer={{
          kind: "owner",
          isPublic: viewer.isPublic,
          connectedMacs: macs.length,
        }}
      />
    );
  }
  const state = await readCachedPublicPetState(publicId);
  if (state === null) notFound();
  return (
    <OwnerPetPage
      initialState={state}
      renderedAt={renderedAt}
      viewer={{ kind: "visitor", ownPublicId: viewer?.publicId ?? null }}
    />
  );
}
