import { FilesIcon } from "@phosphor-icons/react/dist/ssr/Files";
import { LightbulbIcon } from "@phosphor-icons/react/dist/ssr/Lightbulb";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { THESIS_PATH } from "#src/fund/files/check-file-path.ts";
import { countListedFiles } from "#src/fund/files/list-shown-files.ts";
import { FileLinkRow } from "#src/fund/ui/file-link-row.tsx";
import { IdealPortfolioSource } from "#src/fund/ui/ideal-portfolio-source.tsx";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { ViewList } from "#src/fund/ui/view-list.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadLatestFileVersion } from "#src/fund/views/load-versioned-file.ts";
import { loadViewsPage } from "#src/fund/views/load-views-page.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Market view", zh: "市场观点" }) };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/thesis");
  const db = getFundDb();
  const [thesis, agentNames, otherFiles, views] = await Promise.all([
    loadLatestFileVersion(db, THESIS_PATH),
    loadAgentNames(db),
    countListedFiles(db),
    loadViewsPage(db),
  ]);

  const seed = await loadTeamTextSeed(locale, {
    reason: thesis?.reason,
    views,
    keys: [...views.held, ...views.dropped].map((view) => keyWords(view.name)),
  });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Market view", zh: "市场观点" })}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "Market view", zh: "市场观点" })}
          description={t({
            en: "How the portfolio manager expects businesses and industries to change over the coming years, and the investment thesis that follows.",
            zh: "基金经理对未来几年业务和行业变化的判断，以及由此得出的投资主线。",
          })}
        />
        {views.held.length === 0 && views.dropped.length === 0 ? (
          <EmptyState
            icon={<LightbulbIcon weight="bold" />}
            title={t({ en: "No views yet", zh: "还没有结构性判断" })}
            description={t({
              en: "The portfolio manager writes them. Every version is kept.",
              zh: "由基金经理撰写。每一版都会保留。",
            })}
          />
        ) : null}
        {views.held.length === 0 ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Views held", zh: "坚持的判断" })}
            description={
              views.ideal === null ? (
                t({
                  en: "Each is a chain of cause and effect, with what would show it wrong.",
                  zh: "每条判断都是一条因果链，并写明什么会证明它错了。",
                })
              ) : (
                <IdealPortfolioSource
                  ideal={views.ideal}
                  template={t({
                    en: "Each is a chain of cause and effect, with what would show it wrong. Its target is the share of the fund that the ideal portfolio of {date} puts in the stocks resting on it. A stock that rests on two views counts in both.",
                    zh: "每条判断都是一条因果链，并写明什么会证明它错了。目标是{date}理想组合放在依据它的股票上的合计仓位。一只股票依据两条判断时，两条都计入。",
                  })}
                />
              )
            }
          >
            <ViewList views={views.held} />
          </Section>
        )}
        {views.dropped.length === 0 ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Views dropped", zh: "已放弃的判断" })}
            description={t({
              en: "Views the portfolio manager no longer holds, and why.",
              zh: "基金经理不再坚持的判断，以及原因。",
            })}
          >
            <ViewList views={views.dropped} />
          </Section>
        )}
        <Section
          level={2}
          look="heading"
          title={t({ en: "Investment thesis", zh: "投资主线" })}
          description={t({
            en: "How the portfolio follows from the views. The portfolio manager writes a new version when the views change.",
            zh: "组合如何从这些判断中得出。判断变了，基金经理会写新版本。",
          })}
        >
          {thesis === null ? (
            <EmptyState
              icon={<FilesIcon weight="bold" />}
              title={t({ en: "No thesis yet", zh: "还没有投资主线" })}
              description={t({
                en: "The portfolio manager writes it. Every version is kept.",
                zh: "由基金经理撰写。每一版都会留在这里。",
              })}
            />
          ) : (
            <FileLinkRow
              version={thesis}
              href={getLocalePath("/thesis/file", locale)}
              agentNames={agentNames}
            />
          )}
        </Section>
        <Section
          level={2}
          look="heading"
          title={t({ en: "The team's files", zh: "团队的文件" })}
          description={
            otherFiles === 0
              ? t({
                  en: "Research and notes the team keeps between sessions. There are none yet.",
                  zh: "团队在每次工作之间保存的研究档案和笔记。目前还没有。",
                })
              : t({
                  en: "Research and notes the team keeps between sessions: {n} files.",
                  zh: "团队在每次工作之间保存的研究档案和笔记，共 {n} 个文件。",
                }).replace("{n}", String(otherFiles))
          }
        >
          <div>
            <Button
              href={getLocalePath("/files", locale)}
              look="outline"
              size="sm"
              icon={<FilesIcon weight="bold" />}
            >
              {t({ en: "Open the files", zh: "打开文件" })}
            </Button>
          </div>
        </Section>
      </NavigationStack>
    </TeamTextSeed>
  );
}
