import { CalculatorIcon } from "@phosphor-icons/react/dist/ssr/Calculator";
import { ChartLineUpIcon } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { FilmSlateIcon } from "@phosphor-icons/react/dist/ssr/FilmSlate";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/ssr/GraduationCap";
import { PackageIcon } from "@phosphor-icons/react/dist/ssr/Package";
import { PiggyBankIcon } from "@phosphor-icons/react/dist/ssr/PiggyBank";
import { PlantIcon } from "@phosphor-icons/react/dist/ssr/Plant";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { SuitcaseRollingIcon } from "@phosphor-icons/react/dist/ssr/SuitcaseRolling";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { AGENTS_ORIGIN } from "#src/agents-origin.mjs";
import AGSB from "#src/brand/AGSB.webp";
import { brand } from "#src/brand/brand.stylex.ts";
import BristolLogo from "#src/brand/bristol-logo.tsx";
import CitadelLogo from "#src/brand/citadel-logo.tsx";
import NottinghamLogo from "#src/brand/nottingham-logo.tsx";
import SpotifyLogo from "#src/brand/spotify-logo.tsx";
import WtcLogo from "#src/brand/wtc-logo.tsx";
import { BUDDY_ORIGIN } from "#src/buddy-origin.mjs";
import { FINANCE_ORIGIN } from "#src/finance-origin.mjs";
import { FUND_ORIGIN } from "#src/fund-origin.mjs";
import { EducationCard } from "#src/home/education-card.tsx";
import { ExperienceCard } from "#src/home/experience-card.tsx";
import { projectCardTokens } from "#src/home/project-card.stylex.ts";
import { ProjectCard } from "#src/home/project-card.tsx";
import { TRIPS_ORIGIN } from "#src/trips-origin.mjs";

export default async function Home(props: PageProps) {
  const { locale } = await props.params;
  return (
    <>
      <section data-prose css={[stack.item, styles.heroContainer]}>
        <h1 css={[typeRole.fluidDisplay, styles.display]}>
          {t({ en: "Hi, I'm Qingqi.", zh: "嗨，我叫石清琪。" })}
          <br />
          {t({
            en: "I'm a software engineer.",
            zh: "我是一名软件工程师。",
          })}
        </h1>
        <p css={[typeRole.fluidLead, styles.brief]}>
          {t(
            {
              en: "Embracing the <strong>craftsman's spirit</strong>, I pursue <strong>perfection</strong>, <strong>precision</strong> and <strong>patience</strong> in software engineering and all aspects of life.",
              zh: "我信奉<strong>工匠精神</strong>。工匠用他们<strong>敬业</strong>、<strong>专注</strong>和<strong>精益求精</strong>的精神雕琢产品。无论是工作还是生活，我都这样要求自己。",
            },
            { parse: true },
          )}
        </p>
      </section>

      <div css={stack.section}>
        <section css={stack.tight}>
          <h2 css={[typeRole.fluidH2, styles.sectionTitle]}>
            {t({ en: "Projects", zh: "项目" })}
          </h2>
          <div css={styles.cardList}>
            <ProjectCard
              icon={GraduationCapIcon}
              href="https://studentloanstudy.uk/"
              target="_blank"
              css={[styles.card, styles.studentLoan]}
              name={t({ en: "Student Loan Calculator", zh: "学生贷款计算器" })}
              description={t({
                en: "Calculate and understand your student loan.",
                zh: "计算和了解您的学生贷款。",
              })}
            />
            <ProjectCard
              icon={FilmSlateIcon}
              href={getLocalePath("/movie-database", locale)}
              css={[styles.card, styles.movieDatabase]}
              name={t({ en: "Movie Database", zh: "电影数据库" })}
              description={t({
                en: "Chat with AI to find your next watch, or browse what's trending.",
                zh: "让 AI 帮你找下一部佳片，或浏览当下热门。",
              })}
              scroll
            />
            <ProjectCard
              icon={PlantIcon}
              href={`${BUDDY_ORIGIN}${getLocalePath("/", locale)}`}
              css={[styles.card, styles.buddy]}
              name={t({ en: "Buddy", zh: "搭子" })}
              description={t({
                en: "Your Claude pet, live on your phone: a little sprout that grows as you code.",
                zh: "你的 Claude 宠物，在手机上实时看：一棵随你写代码长大的小苗。",
              })}
            />
            <ProjectCard
              icon={RobotIcon}
              href={`${AGENTS_ORIGIN}${getLocalePath("/", locale)}`}
              css={[styles.card, styles.agents]}
              name={t({ en: "Agents", zh: "智能体" })}
              description={t({
                en: "Edit the prompts, tools and models of your AI agents without a deployment.",
                zh: "不用重新部署，就能改你的 AI 智能体的提示词、工具和模型。",
              })}
            />
            <ProjectCard
              icon={PiggyBankIcon}
              href={`${FINANCE_ORIGIN}${getLocalePath("/", locale)}`}
              css={[styles.card, styles.finance]}
              name={t({ en: "Finance", zh: "家庭账本" })}
              description={t({
                en: "A private money tracker for our household: spending, balances and net worth.",
                zh: "我们家的私人账本：记录开支、余额和净资产。",
              })}
              scroll
            />
            <ProjectCard
              icon={ChartLineUpIcon}
              href={`${FUND_ORIGIN}${getLocalePath("/", locale)}`}
              css={[styles.card, styles.fund]}
              name={t({ en: "Paper Fund", zh: "模拟基金" })}
              description={t({
                en: "A private paper-trading fund where a team of AI agents decides the trades.",
                zh: "我的私人模拟盘：由一支 AI 团队研究市场、决定买卖。",
              })}
            />
            <ProjectCard
              icon={SuitcaseRollingIcon}
              href={`${TRIPS_ORIGIN}${getLocalePath("/", locale)}`}
              css={[styles.card, styles.trips]}
              name={t({ en: "Trips", zh: "旅行计划" })}
              description={t({
                en: "A shared day-by-day plan for a group trip, with an assistant that edits it.",
                zh: "同行的每个人看同一份行程，手机上按天看，还有助手帮你改计划。",
              })}
            />
            <ProjectCard
              icon={CalculatorIcon}
              href={getLocalePath("/calculator", locale)}
              css={[styles.card, styles.calculator]}
              name={t({ en: "Calculator", zh: "计算器" })}
              description={t({
                en: "A simple calculator demo.",
                zh: "一个简单的计算器演示",
              })}
              scroll
            />
            <ProjectCard
              icon={PackageIcon}
              href={getLocalePath("/design-system", locale)}
              css={[styles.card, styles.designSystem]}
              name={t({ en: "Design System", zh: "设计系统" })}
              description={t({
                en: "A refined visual language, crafted with care.",
                zh: "精心打造的精致视觉语言。",
              })}
              scroll
            />
          </div>
        </section>

        <section css={stack.tight}>
          <h2 css={[typeRole.fluidH2, styles.sectionTitle]}>
            {t({ en: "Professional Experiences", zh: "职业经历" })}
          </h2>
          <div css={styles.cardList}>
            <ExperienceCard
              logo={<CitadelLogo />}
              dates={t({ en: "Aug 2021 - Now", zh: "2021年8月 至今" })}
              dateTime="2021-08"
              href={getLocalePath("/experiences/citadel", locale)}
              css={styles.card}
              aria-label={t({
                en: "Citadel August 2021 to now, click to view details",
                zh: "Citadel (城堡投资) 2021年8月至今，点击查看详情",
              })}
              scroll
            />
            <ExperienceCard
              logo={<SpotifyLogo />}
              dates={t({
                en: "Jul 2019 - Aug 2021",
                zh: "2019年7月 - 2021年8月",
              })}
              dateTime="2019-07"
              href={getLocalePath("/experiences/spotify", locale)}
              css={styles.card}
              aria-label={t({
                en: "Spotify July 2019 to August 2021, click to view details",
                zh: "Spotify 2019年7月至2021年8月，点击查看详情",
              })}
            />
            <ExperienceCard
              logo={<WtcLogo />}
              dates={t({
                en: "Sep 2017 - Jul 2019",
                zh: "2017年9月 - 2019年7月",
              })}
              dateTime="2017-09"
              href={getLocalePath(
                "/experiences/wunderman-thompson-commerce",
                locale,
              )}
              css={styles.card}
              aria-label={t({
                en: "Wunderman Thompson Commerce September 2017 to July 2019, click to view details",
                zh: "Wunderman Thompson Commerce 2017年9月至2019年7月，点击查看详情",
              })}
            />
          </div>
        </section>
        <section css={stack.tight}>
          <h2 css={[typeRole.fluidH2, styles.sectionTitle]}>
            {t({ en: "Education", zh: "教育" })}
          </h2>
          <div css={styles.cardList}>
            <EducationCard
              logo={
                <BristolLogo
                  title={t({ en: "University of Bristol", zh: "布里斯托大学" })}
                />
              }
              name={t({ en: "University of Bristol", zh: "布里斯托大学" })}
              dates={t({
                en: "Sep 2016 - Jan 2018",
                zh: "2016年9月 - 2018年1月",
              })}
              dateTime="2016-09"
              href={getLocalePath("/education/university-of-bristol", locale)}
              css={styles.card}
            />
            <EducationCard
              logo={
                <NottinghamLogo
                  title={t({
                    en: "University of Nottingham",
                    zh: "诺丁汉大学",
                  })}
                />
              }
              name={t({ en: "University of Nottingham", zh: "诺丁汉大学" })}
              dates={t({
                en: "Sep 2013 - Jul 2016",
                zh: "2013年9月 - 2016年7月",
              })}
              dateTime="2013-09"
              href={getLocalePath(
                "/education/university-of-nottingham",
                locale,
              )}
              css={styles.card}
            />
            <EducationCard
              logo={{
                src: AGSB,
                alt: t({ en: "Altrincham", zh: "奥尔特灵厄姆" }),
              }}
              name={t({ en: "Altrincham", zh: "奥尔特灵厄姆" })}
              nameSubText={t({
                en: "Grammar School for Boys",
                zh: "文法男校",
              })}
              dates={t({
                en: "Sep 2011 - Jul 2013",
                zh: "2011年9月 - 2013年7月",
              })}
              dateTime="2011-09"
              href={getLocalePath(
                "/education/altrincham-grammar-school-for-boys",
                locale,
              )}
              css={styles.card}
            />
          </div>
        </section>
      </div>
    </>
  );
}

const styles = stylex.create({
  heroContainer: {
    paddingBlockStart: `clamp(${space._12}, 30dvh, ${space._14})`,
    paddingBlockEnd: {
      default: space._7,
      [breakpoints.sm]: space._9,
    },
  },
  display: {
    margin: 0,
  },
  brief: {
    margin: 0,
  },
  sectionTitle: {
    margin: 0,
  },
  cardList: {
    display: "flex",
    flexWrap: "wrap",
  },
  card: {
    width: {
      default: "100%",
      [breakpoints.sm]: "50%",
      [breakpoints.md]: "33.3%",
      [breakpoints.lg]: "25%",
    },
  },
  movieDatabase: {
    [projectCardTokens.brand]: brand.tmdb,
  },
  designSystem: {
    [projectCardTokens.brand]: color.primary,
  },
  calculator: {
    [projectCardTokens.brand]: brand.calculator,
  },
  studentLoan: {
    [projectCardTokens.brand]: brand.studentLoan,
  },
  buddy: {
    [projectCardTokens.brand]: brand.buddy,
  },
  agents: {
    [projectCardTokens.brand]: brand.agents,
  },
  finance: {
    [projectCardTokens.brand]: brand.finance,
  },
  fund: {
    [projectCardTokens.brand]: brand.fund,
  },
  trips: {
    [projectCardTokens.brand]: brand.trips,
  },
});
