import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, space } from "@tuja/ui/tokens.stylex";
import { HomeFooter } from "#src/home/home-footer.tsx";
import { homeLayout, homeTokens } from "#src/home/home-layout.stylex.ts";
import { KeepScreen } from "#src/home/keep-screen.tsx";
import { LightSnake } from "#src/home/light-snake/light-snake.tsx";
import { ProjectWheel } from "#src/home/project-wheel/project-wheel.tsx";
import { currentMonth } from "#src/home/resume/current-month.ts";
import { Resume } from "#src/home/resume/resume.tsx";
import { ScreenTitle } from "#src/home/screen-title.tsx";
import { ScrollCue } from "#src/home/scroll-cue.tsx";

/**
 * An upright tablet. Its screen is so tall that words at the foot go unseen, so
 * they begin where the beam of light ends.
 */
const TABLET = "@media (min-width: 600px) and (orientation: portrait)";
/** A low screen has a shorter arrow, or the words would stand in the light. */
const LOW = "@media (min-height: 481px) and (max-height: 640px)";
/** A phone on its side has room for the words alone. */
const SHORT = "@media (max-height: 480px)";

export default async function Home(props: PageProps) {
  const { locale } = await props.params;
  return (
    <>
      <section
        data-snap=""
        data-prose
        css={[stack.item, pageColumn.base, styles.heroContainer, styles.apart]}
      >
        <h1 css={[typeRole.fluidDisplay, styles.display]}>
          {t({ en: "I'm Qingqi.", zh: "我是石清琪。" })}
        </h1>
        <p css={[typeRole.fluidLead, styles.brief]}>
          {t({
            en: "Making things in earnest.",
            zh: "认真做点东西。",
          })}
        </p>
        <div css={styles.cue}>
          <ScrollCue
            to="projects"
            label={t({ en: "Scroll to the projects", zh: "往下看项目" })}
          />
        </div>
      </section>

      <section id="projects" data-snap="" css={[styles.screen, styles.apart]}>
        <h2 css={a11y.srOnly}>{t({ en: "Things I've made", zh: "我做的" })}</h2>
        <ProjectWheel />
      </section>

      <section
        id="resume"
        data-snap=""
        css={[pageColumn.base, styles.resume, styles.apart]}
      >
        <ScreenTitle>{t({ en: "Experience", zh: "经历" })}</ScreenTitle>
        <Resume builtAt={currentMonth()} />
      </section>

      <FlowBlock as="section" data-snap="" css={[styles.screen, styles.last]}>
        <LightSnake />
        <HomeFooter locale={locale} />
      </FlowBlock>
      <KeepScreen />
    </>
  );
}

const styles = stylex.create({
  heroContainer: {
    // Safari hangs a Chinese full stop past the edge of a narrow screen.
    overflowX: "clip",
    display: "flex",
    flexDirection: "column",
    justifyContent: { default: "flex-end", [TABLET]: "flex-start" },
    position: "relative",
    minBlockSize: homeTokens.screen,
    paddingBlockStart: {
      default: null,
      [TABLET]: `calc(${homeTokens.screen} * 0.46)`,
    },
    paddingBlockEnd: {
      default: "8rem",
      [breakpoints.lg]: "8.5rem",
      [LOW]: "5rem",
      [SHORT]: space._7,
    },
  },
  cue: {
    display: { default: "block", [SHORT]: "none" },
    position: "absolute",
    insetBlockEnd: { default: space._5, [LOW]: space._3 },
  },
  screen: {
    position: "relative",
    minBlockSize: homeTokens.screen,
  },
  apart: {
    marginBlockEnd: homeLayout.behindToolbar,
  },
  display: {
    margin: 0,
    // Each Chinese line stays on one line on a phone.
    [font.vpDisplay]: {
      default: "min(2.8rem, 9vw)",
      [breakpoints.md]: "3.75rem",
      [breakpoints.lg]: "5.25rem",
      [TABLET]: "min(6rem, 8.2vw)",
    },
  },
  brief: {
    [font.vpSubDisplay]: { default: null, [TABLET]: "min(1.625rem, 2.75vw)" },
    maxInlineSize: "38em",
    // Justified lines that `pretty` ends early have wide gaps in Safari.
    textAlign: "start",
    textWrap: { default: "pretty", ":lang(zh)": "wrap" },
    margin: 0,
  },
  resume: {
    position: "relative",
    overflow: "clip",
  },
  last: {
    display: "flex",
    flexDirection: "column",
  },
});
