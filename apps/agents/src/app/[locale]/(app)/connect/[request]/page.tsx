import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { z } from "zod";
import { keyRequestStore } from "#src/api-keys/key-request-store.ts";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { ApproveKey } from "#src/connect/approve-key.tsx";
import { users } from "#src/db/auth-schema.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { inProject } from "#src/projects/in-project.ts";

interface RequestPageProps {
  params: Promise<{ locale: SupportedLocale; request: string }>;
}

export async function generateMetadata(
  props: RequestPageProps,
): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Approve an app", zh: "同意接入" }) };
}

/** Where a person lets the key that their coding agent asked for open their account. */
export default async function Page({ params }: RequestPageProps) {
  const { locale: given, request: id } = await params;
  const locale = validateLocale(given);
  const { projectId, userId } = await requirePageSession(
    locale,
    `/connect/${id}`,
  );
  const db = getAgentsDb();
  const [request, [user]] = await Promise.all([
    z.uuid().safeParse(id).success
      ? keyRequestStore.find(db, id, new Date())
      : null,
    db.select({ email: users.email }).from(users).where(eq(users.id, userId)),
  ]);
  const registered = request
    ? await inProject(db, projectId, (scope) =>
        registeredAgents.listOfApp(scope, request.app),
      )
    : [];
  const gone = t({
    en: "This link no longer works",
    zh: "这个链接已经失效",
  });
  return (
    <NavigationStack
      label={request?.app ?? gone}
      css={pageColumn.settings}
      back={{
        href: getLocalePath("/", locale),
        label: t({ en: "Agents", zh: "智能体" }),
      }}
    >
      {request ? (
        <ApproveKey
          id={id}
          app={request.app}
          projectId={projectId}
          ending={request.ending}
          email={user.email}
          agents={registered.map(({ name }) => name[locale])}
        />
      ) : (
        <PageHeader
          title={gone}
          description={t({
            en: "Someone approved it already, or it is more than 7 days old. If your app is not connected yet, ask your coding agent for a new link.",
            zh: "可能已经同意过了，也可能超过了 7 天。如果 app 还没接好，请让编程助手给你一个新链接。",
          })}
        />
      )}
    </NavigationStack>
  );
}
