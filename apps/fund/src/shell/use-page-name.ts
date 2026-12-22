import { t } from "@tuja/i18n";
import type { TrailPage } from "./next-trail.ts";

const PARTED = ["/research/views/", "/stocks/", "/manager/sessions/"] as const;

/** The short names of the pages, for the tab bar and the way back. It takes a path without the locale. */
export function usePageName(): (path: TrailPage["path"]) => string {
  const names: Readonly<Record<string, string>> = {
    "/": t({ en: "Fund", zh: "基金" }),
    "/research": t({ en: "Research", zh: "研究" }),
    "/manager": t({ en: "Manager", zh: "经理" }),
    "/settings": t({ en: "Settings", zh: "设置" }),
    "/account": t({ en: "Accounts", zh: "账目" }),
    "/account/trades": t({ en: "Trades", zh: "买卖记录" }),
    "/account/limits": t({ en: "Limits", zh: "限额" }),
    "/account/limits/terms": t({ en: "Trading terms", zh: "交易规则" }),
    "/research/cash": t({ en: "Cash", zh: "现金" }),
    "/research/dropped": t({ en: "Views dropped", zh: "放弃过的判断" }),
    "/research/screen": t({ en: "Screen conditions", zh: "筛选条件" }),
    "/manager/sessions": t({ en: "Every session", zh: "全部工作记录" }),
    "/manager/former": t({ en: "The former team", zh: "前一个团队" }),
    "/manager/notes": t({ en: "Your notes", zh: "你的留言" }),
    "/files": t({ en: "Files", zh: "文件" }),
  };
  const view = t({ en: "The view", zh: "大判断" });
  const session = t({ en: "Session", zh: "工作记录" });
  const replay = t({ en: "Replay", zh: "回放" });
  const versions = t({ en: "Versions", zh: "历次版本" });
  const back = t({ en: "Back", zh: "返回" });
  return (path) => {
    if (Object.hasOwn(names, path)) return names[path];
    const root = PARTED.find((start) => path.startsWith(start));
    if (root === undefined) return back;
    const [id, ...parts] = path.slice(root.length).split("/");
    const part = parts.at(0);
    switch (root) {
      case "/manager/sessions/":
        return part === undefined ? session : replay;
      case "/research/views/":
        return part === undefined ? view : back;
      case "/stocks/":
        return part === undefined
          ? decodeURIComponent(id)
          : part === "versions"
            ? versions
            : back;
    }
  };
}
