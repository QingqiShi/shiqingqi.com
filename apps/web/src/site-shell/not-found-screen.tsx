import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { getLocale } from "@tuja/i18n/server-locale";
import { BUDDY_ORIGIN } from "#src/buddy-origin.mjs";
import { LazyNotFoundContent } from "./lazy-not-found-content.tsx";

/**
 * The site's 404: what happened, then somewhere to go. Both `not-found.tsx`
 * files render it. It owns the Shell, so the two cannot drift apart on chrome
 * or on the header clearance that the chrome needs.
 *
 * It is a Server Component on purpose. `not-found.tsx` is not one of the
 * page/layout entry points that the i18n Codegen traces, so it gets no client
 * Bundle. Every Translation here must compile to the server lookup, and the
 * client content takes its copy as props.
 *
 * The Locale comes from the server locale store, the same source the server
 * `t()` lookup reads, so the copy and the localized hrefs cannot disagree.
 */
export function NotFoundScreen() {
  const locale = getLocale();

  return (
    <LazyNotFoundContent
      locale={locale}
      copy={{
        label: t({ en: "Page not found", zh: "页面不存在" }),
        home: t({ en: "Home", zh: "首页" }),
        heading: t({ en: "This page doesn't exist", zh: "该页面不存在" }),
        description: t({
          en: "The link may be out of date, or the page may have moved. Everything else still works.",
          zh: "链接可能已失效，或页面已移动。其余内容都还在。",
        }),
        backToHome: t({ en: "Back to home", zh: "返回首页" }),
        destinations: t({ en: "Other places to go", zh: "其他去处" }),
        themeSwitch: [
          t({ en: "Switch to light theme", zh: "切换至浅色模式" }),
          t({ en: "Switch to dark theme", zh: "切换至深色模式" }),
        ],
        localeSelector: t({ en: "Select a language", zh: "选择语言" }),
      }}
      // These are the same `t()` pairs as the home page's Projects, so the two
      // surfaces read identically and the Keys dedupe in the Bundle. The strings
      // are still two copies, because there is no Project registry to share: edit
      // both sides together.
      destinations={[
        {
          icon: "movieDatabase",
          href: getLocalePath("/movie-database", locale),
          name: t({ en: "Movie Database", zh: "电影数据库" }),
          description: t({
            en: "Chat with AI to find your next watch, or browse what's trending.",
            zh: "让 AI 帮你找下一部佳片，或浏览当下热门。",
          }),
        },
        {
          icon: "buddy",
          href: `${BUDDY_ORIGIN}${getLocalePath("/", locale)}`,
          name: t({ en: "Buddy", zh: "搭子" }),
          description: t({
            en: "Your Claude pet, live on your phone: a little sprout that grows as you code.",
            zh: "你的 Claude 宠物，在手机上实时看：一棵随你写代码长大的小苗。",
          }),
        },
        {
          icon: "designSystem",
          href: getLocalePath("/design-system", locale),
          name: t({ en: "Design System", zh: "设计系统" }),
          description: t({
            en: "A refined visual language, crafted with care.",
            zh: "精心打造的精致视觉语言。",
          }),
        },
      ]}
    />
  );
}
