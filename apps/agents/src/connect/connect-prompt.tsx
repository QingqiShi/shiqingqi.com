import { t } from "@tuja/i18n";
import { CopyBlock } from "./copy-block.tsx";

/** What a person gives to a coding agent, which then connects the app by itself. */
export function ConnectPrompt() {
  return (
    <CopyBlock
      text={t({
        en: "Read https://agents.qingqi.dev/integrate.md and connect the AI agents of this app to it.",
        zh: "请阅读 https://agents.qingqi.dev/integrate.md，把这个 app 的 AI 智能体接入进去。",
      })}
    />
  );
}
