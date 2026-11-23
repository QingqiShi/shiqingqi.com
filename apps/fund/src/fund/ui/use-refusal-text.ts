import { ApiError } from "@tuja/auth-ui/api-error";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";

function textIn(body: unknown, locale: string): string | null {
  if (typeof body !== "object" || body === null || !("text" in body)) {
    return null;
  }
  const { text } = body;
  if (typeof text !== "object" || text === null || !(locale in text)) {
    return null;
  }
  const own: unknown = Reflect.get(text, locale);
  return typeof own === "string" ? own : null;
}

/**
 * Why a request of the owner failed, in the site's language: the platform's
 * own sentence when it gave one in both languages, else a plain sentence for
 * the kind of failure.
 */
export function useRefusalText(): (cause: unknown) => string {
  const locale = useLocale();
  const badForm = t({
    en: "Some of what was sent is missing or not a number the site accepts. Check the entries and try again.",
    zh: "提交的内容不完整，或有数字格式不对。请检查后再试。",
  });
  const signedOut = t({
    en: "You are signed out. Sign in again, then try again.",
    zh: "登录已失效。请重新登录后再试。",
  });
  const refused = t({
    en: "The site did not accept this request. Reload the page and try again.",
    zh: "网站没有接受这次请求。请刷新页面后再试。",
  });
  const failed = t({
    en: "Something went wrong, and it may not have been saved. Reload the page to see, then try again.",
    zh: "出了问题，可能没有保存。请刷新页面查看后再试。",
  });
  const offline = t({
    en: "The site could not be reached. Check the connection and try again.",
    zh: "连不上网站。请检查网络后再试。",
  });
  return (cause) => {
    if (!(cause instanceof ApiError)) {
      return cause instanceof TypeError ? offline : failed;
    }
    const own = textIn(cause.body, locale);
    if (own !== null) return own;
    if (cause.code === "invalid_body") return badForm;
    if (cause.status === 401) return signedOut;
    if (cause.status === 403) return refused;
    return failed;
  };
}
