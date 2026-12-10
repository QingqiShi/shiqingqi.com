import { t } from "@tuja/i18n";

/** What an agent in a turn is doing, from the tool it called last in the turn: a few words short enough to fit under its seat in the room. */
export function useToolLabel(): (tool: string | null) => string {
  const thinking = t({ en: "Thinking", zh: "思考中" });
  const labels: Partial<Record<string, string>> = {
    bash: t({ en: "Running code", zh: "运行代码" }),
    get_data: t({ en: "Getting data", zh: "查数据" }),
    WebSearch: t({ en: "Web search", zh: "搜索网页" }),
    WebFetch: t({ en: "Reading a page", zh: "读网页" }),
    Skill: t({ en: "Reading a guide", zh: "看指南" }),
    Agent: t({ en: "Delegating", zh: "交给子代理" }),
    send_private_message: t({ en: "Messaging", zh: "发私信" }),
    speak: t({ en: "Speaking", zh: "发言" }),
    raise_hand: t({ en: "Raising a hand", zh: "举手" }),
    lower_hand: t({ en: "Lowering a hand", zh: "放下手" }),
    get_status: t({ en: "Reading the book", zh: "看账本" }),
    set_reminder: t({ en: "Setting a reminder", zh: "设提醒" }),
    cancel_reminder: t({ en: "Cancelling a reminder", zh: "取消提醒" }),
    list_sessions: t({ en: "Past sessions", zh: "翻看往期" }),
    read_session: t({ en: "Past sessions", zh: "翻看往期" }),
    propose_order: t({ en: "Proposing an order", zh: "提议订单" }),
    withdraw_order: t({ en: "Withdrawing an order", zh: "撤回订单" }),
    cancel_order: t({ en: "Cancelling an order", zh: "撤销订单" }),
    sign_off: t({ en: "Reviewing an order", zh: "审核订单" }),
    hire_analyst: t({ en: "Hiring", zh: "招分析师" }),
    dismiss_analyst: t({ en: "Dismissing", zh: "辞退分析师" }),
  };
  return (tool) => (tool === null ? thinking : (labels[tool] ?? tool));
}
