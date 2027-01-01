import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import type { SupportedLocale } from "@tuja/i18n/types";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { Anchor } from "#src/links/anchor.tsx";
import { CurrentYear } from "#src/site-shell/current-year.tsx";

const BUILD_YEAR = new Date().getFullYear();

/** Who owns the site and where else to find me. */
export function HomeFooter({ locale }: { locale: SupportedLocale }) {
  return (
    <footer css={[flex.wrap, pageColumn.base, typeRole.label, styles.footer]}>
      <p css={styles.rights}>
        © <CurrentYear initialYear={BUILD_YEAR} />{" "}
        {t({ en: "Qingqi Shi", zh: "石清琪" })}
        {t({ en: ". The code is open source under the ", zh: "，代码以 " })}
        <Anchor
          href="https://github.com/QingqiShi/shiqingqi.com/blob/master/LICENSE"
          target="_blank"
          rel="license noopener noreferrer"
          indicateExternal={false}
          css={styles.link}
        >
          {t({ en: "MIT licence", zh: "MIT 许可" })}
        </Anchor>
        {t({ en: ".", zh: "开源。" })}
      </p>
      <nav
        aria-label={t({ en: "Social accounts", zh: "社交账号" })}
        css={[flex.row, styles.links]}
      >
        <Anchor
          href="https://github.com/QingqiShi"
          target="_blank"
          rel="nofollow me noopener noreferrer"
          indicateExternal={false}
          css={[a11y.touchRow, styles.link, styles.account]}
        >
          GitHub
        </Anchor>
        <Anchor
          href={
            locale === "zh"
              ? "https://www.linkedin.com/in/qingqi-shi/?locale=zh_CN"
              : "https://www.linkedin.com/in/qingqi-shi/"
          }
          target="_blank"
          rel="nofollow me noopener noreferrer"
          indicateExternal={false}
          css={[a11y.touchRow, styles.link, styles.account]}
        >
          LinkedIn
        </Anchor>
      </nav>
    </footer>
  );
}

const styles = stylex.create({
  footer: {
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: rhythm.group,
    rowGap: rhythm.inline,
    paddingBlockEnd: `calc(${space._5} + env(safe-area-inset-bottom))`,
  },
  rights: {
    margin: 0,
    color: color.mutedForeground,
  },
  links: {
    gap: rhythm.group,
  },
  account: {
    display: "flex",
    alignItems: "center",
  },
  link: {
    color: color.foreground,
  },
});
