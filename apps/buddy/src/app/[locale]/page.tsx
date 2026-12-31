import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Link } from "@tuja/next-links/link";
import { breakpoints, pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { Divider } from "@tuja/ui/components/divider";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Heading } from "@tuja/ui/components/heading";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { pageColumn, pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { cluster, row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import {
  border,
  controlHeight,
  controlSize,
  font,
  rhythm,
  safeArea,
  shadow,
  space,
} from "@tuja/ui/tokens.stylex";
import type { Metadata } from "next";
import { DemoScene } from "#src/home-page/demo-scene.tsx";
import {
  INSTALL_ID,
  InstallGuide,
  MOD_URL,
} from "#src/home-page/install-guide.tsx";
import { macAppCrop } from "#src/home-page/mac-app-crop.stylex.ts";
import { MacAppPicture } from "#src/home-page/mac-app-picture.tsx";
import { readDemoPetState } from "#src/home-page/read-demo-pet-state.ts";
import { LanguageButton } from "#src/i18n/language-button.tsx";
import { Anchor } from "#src/links/anchor.tsx";
import { CornerLink } from "#src/owner-page/corner-link.tsx";
import { petPageColumn } from "#src/owner-page/pet-page-column.stylex.ts";
import { sceneHeight, sceneTokens } from "#src/owner-page/scene.stylex.ts";
import { fillTemplate } from "#src/pet/fill-template.ts";
import { BuddyLogo } from "#src/pwa/buddy-logo.tsx";
import { getPageAccount } from "#src/server/account/get-page-account.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return {
    description: t({
      en: "Miao, a pet raised in Claude Code, live on your phone.",
      zh: "小苗，养在 Claude Code 里的宠物，手机上随时能看。",
    }),
  };
}

/**
 * The home page, for someone who has never seen Miao: first the pet, in the same window as on
 * its own page, then what it is, where it lives on the Mac, and the one thing to do next.
 */
export default async function HomePage({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  const renderedAt = new Date().getTime();
  const [account, demo] = await Promise.all([
    getPageAccount(),
    readDemoPetState(renderedAt),
  ]);

  const homeHref = getLocalePath("/", locale);
  const installHref = `${homeHref}#${INSTALL_ID}`;
  const signInHref = getLocalePath("/sign-in", locale);
  const wordmark = t({ en: "Buddy", zh: "搭子" });
  const signInLabel = t({ en: "Sign in", zh: "登录" });
  const headerLink = [
    a11y.touchTarget,
    a11y.focusRing,
    typeRole.label,
    styles.headerLink,
  ];

  return (
    <NavigationStack label={wordmark} flush>
      <div css={[pageColumn.base, styles.header]}>
        <Link href={homeHref} {...stylex.props(headerLink, styles.wordmark)}>
          <BuddyLogo css={styles.logo} />
          {wordmark}
        </Link>
        {account ? null : (
          <Link href={signInHref} {...stylex.props(headerLink)}>
            {signInLabel}
          </Link>
        )}
      </div>
      <div css={[pageColumn.base, styles.main]}>
        <div css={stack.section}>
          <div css={styles.hero}>
            <div css={styles.phone}>
              <div css={styles.phoneFrame}>
                <div css={styles.phoneScreen}>
                  <DemoScene
                    initialState={demo.state}
                    renderedAt={renderedAt}
                    isLive={demo.isLive}
                    css={styles.banner}
                  >
                    <div css={styles.sceneMarks}>
                      <CornerLink side="start" href={homeHref} isWordmark>
                        {wordmark}
                      </CornerLink>
                      {account ? null : (
                        <CornerLink side="end" href={signInHref}>
                          {signInLabel}
                        </CornerLink>
                      )}
                    </div>
                  </DemoScene>
                </div>
              </div>
              <Text look="caption" tone="muted" css={styles.caption}>
                {demo.isLive ? (
                  <>
                    {fillTemplate(
                      t({
                        en: "@{publicId}'s Miao page, live.",
                        zh: "@{publicId} 的小苗页面，实时同步。",
                      }),
                      { publicId: demo.state.publicId },
                    )}{" "}
                    <Anchor
                      href={getLocalePath(`/u/${demo.state.publicId}`, locale)}
                    >
                      {t({ en: "Visit", zh: "去看看" })}
                    </Anchor>
                  </>
                ) : (
                  t({
                    en: "Sample: Miao's page on your phone",
                    zh: "示例：手机上的小苗页面",
                  })
                )}
              </Text>
            </div>
            <div css={[stack.group, styles.intro]}>
              <div css={stack.item}>
                <Heading level={1} look="display">
                  {t({
                    en: "Miao, a pet raised in Claude\u00A0Code",
                    zh: "小苗，养在 Claude\u00A0Code 里的宠物",
                  })}
                </Heading>
                <Text>
                  {t({
                    en: "Every token you spend grows it a little, and when your quota runs low it worries before you do. It lives beside Claude Code on your Mac, and Buddy brings it to your phone.",
                    zh: "你每花一个 token，它就长大一点；额度快用完时，它比你先着急。它住在 Mac 上的 Claude Code 旁边，连上搭子，手机上也能看。",
                  })}
                </Text>
              </div>
              {account ? (
                <div css={[cluster.item, styles.actions]}>
                  <Button
                    href={getLocalePath(`/u/${account.publicId}`, locale)}
                    look="primary"
                  >
                    {t({ en: "See your Miao", zh: "去看看你的小苗" })}
                  </Button>
                  <Anchor href={installHref}>
                    {t({
                      en: "How to install it on a Mac",
                      zh: "怎么装到 Mac 上",
                    })}
                  </Anchor>
                </div>
              ) : (
                <div css={cluster.item}>
                  <Button href={installHref} look="primary">
                    {t({ en: "Install on your Mac", zh: "装到 Mac 上" })}
                  </Button>
                </div>
              )}
            </div>
            <div css={styles.pictureColumn}>
              <MacAppPicture />
            </div>
          </div>
          <InstallGuide
            syncAction={
              account ? null : (
                <Button href={signInHref} look="outline">
                  {t({ en: "Sign in or sign up", zh: "登录或注册" })}
                </Button>
              )
            }
          />
        </div>
      </div>
      <footer css={pageColumn.base}>
        <Divider />
        <FlowBlock css={[row.item, styles.footer, petPageColumn.content]}>
          <Text as="span" look="caption" tone="muted">
            <Anchor href={MOD_URL} target="_blank" tone="muted">
              {t({ en: "Source on GitHub", zh: "源码在 GitHub" })}
            </Anchor>
          </Text>
          <LanguageButton bleed="end" />
        </FlowBlock>
      </footer>
    </NavigationStack>
  );
}

const PHONE_RADIUS = border.radius_4;
const BEZEL = space._1;
const SCREEN_HEIGHT = "30rem";
/** The width at which the Mac app's crop is as tall as the phone. */
const PICTURE_COLUMN_WIDTH = `calc((${SCREEN_HEIGHT} + 2 * (${BEZEL} + ${border.size_1})) * ${macAppCrop.aspectRatio})`;

const styles = stylex.create({
  // On a phone the scene is the top of the page and holds the wordmark and
  // Sign in. From `lg` the scene is a picture in the hero, so the two links
  // go in this row.
  header: {
    display: { default: "none", [breakpoints.lg]: "flex" },
    alignItems: "center",
    justifyContent: "space-between",
    paddingBlockStart: space._5,
  },
  headerLink: {
    display: "inline-flex",
    alignItems: "center",
    minBlockSize: controlHeight.sm,
    color: color.mutedForeground,
    textDecoration: {
      default: "none",
      ":hover": { default: null, [pointer.canHover]: "underline" },
    },
  },
  wordmark: {
    gap: rhythm.tight,
    fontWeight: font.weight_6,
    color: color.foreground,
  },
  logo: {
    inlineSize: controlSize._7,
    blockSize: controlSize._7,
  },
  footer: {
    justifyContent: "space-between",
  },
  main: {
    paddingBlockStart: { default: 0, [breakpoints.lg]: rhythm.section },
    paddingBlockEnd: rhythm.section,
  },
  // The picture column makes the Mac app picture as tall as the phone, so the two captions
  // align.
  hero: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [breakpoints.lg]: `minmax(0, 1fr) ${PICTURE_COLUMN_WIDTH} 17rem`,
    },
    alignItems: "start",
    columnGap: { default: null, [breakpoints.lg]: rhythm.item },
  },
  // Below `lg` the page column is the page gutter, so this margin takes the
  // scene to the edges of the screen.
  phone: {
    gridColumn: { default: null, [breakpoints.lg]: 3 },
    gridRow: { default: null, [breakpoints.lg]: 1 },
    position: "relative",
    zIndex: 1,
    marginInlineStart: {
      default: `calc(-1 * ${pageGutter.inlineStart})`,
      [breakpoints.lg]: 0,
    },
    marginInlineEnd: {
      default: `calc(-1 * ${pageGutter.inlineEnd})`,
      [breakpoints.lg]: 0,
    },
  },
  phoneFrame: {
    padding: { default: 0, [breakpoints.lg]: BEZEL },
    backgroundColor: { default: null, [breakpoints.lg]: color.card },
    borderWidth: { default: 0, [breakpoints.lg]: border.size_1 },
    borderStyle: "solid",
    borderColor: color.border,
    borderRadius: { default: 0, [breakpoints.lg]: PHONE_RADIUS },
    cornerShape: "squircle",
    boxShadow: { default: null, [breakpoints.lg]: shadow._4 },
  },
  phoneScreen: {
    blockSize: { default: null, [breakpoints.lg]: SCREEN_HEIGHT },
    overflow: { default: null, [breakpoints.lg]: "hidden" },
    borderRadius: {
      default: 0,
      [breakpoints.lg]: `calc(${PHONE_RADIUS} - ${BEZEL})`,
    },
    cornerShape: "squircle",
  },
  // On a phone the scene is shorter, so that the content comes up. From `lg`
  // it fills the phone's screen, which is not the page, so its bottom edge does
  // not fade into the page background.
  banner: {
    blockSize: {
      default: `calc(${safeArea.blockStart} + 17rem)`,
      [breakpoints.md]: sceneHeight.wide,
      [breakpoints.lg]: "100%",
    },
    [sceneTokens.seamFade]: { default: null, [breakpoints.lg]: "transparent" },
  },
  caption: {
    marginInline: "auto",
    marginBlockStart: rhythm.tight,
    paddingInlineStart: {
      default: pageGutter.inlineStart,
      [breakpoints.lg]: 0,
    },
    paddingInlineEnd: { default: pageGutter.inlineEnd, [breakpoints.lg]: 0 },
    textAlign: "center",
  },
  sceneMarks: {
    display: { default: "contents", [breakpoints.lg]: "none" },
  },
  // On a phone the gap is one step smaller, so that the hero's button shows
  // before a scroll.
  intro: {
    gridColumn: { default: null, [breakpoints.lg]: 1 },
    gridRow: { default: null, [breakpoints.lg]: 1 },
    alignSelf: { default: null, [breakpoints.lg]: "center" },
    marginBlockStart: {
      default: rhythm.group,
      [breakpoints.md]: rhythm.section,
      [breakpoints.lg]: 0,
    },
    paddingInlineEnd: { default: 0, [breakpoints.lg]: rhythm.section },
  },
  pictureColumn: {
    gridColumn: { default: null, [breakpoints.lg]: 2 },
    gridRow: { default: null, [breakpoints.lg]: 1 },
    marginBlockStart: { default: rhythm.section, [breakpoints.lg]: 0 },
  },
  actions: {
    flexDirection: { default: "column", [breakpoints.md]: "row" },
    alignItems: { default: "start", [breakpoints.md]: "center" },
    rowGap: rhythm.tight,
  },
});
