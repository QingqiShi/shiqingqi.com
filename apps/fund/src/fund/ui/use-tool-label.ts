import { t } from "@tuja/i18n";
import { isBrowserTool } from "./is-browser-tool.ts";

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
    SendMessage: t({ en: "Following up", zh: "追问子代理" }),
    send_private_message: t({ en: "Messaging", zh: "发私信" }),
    speak: t({ en: "Speaking", zh: "发言" }),
    raise_hand: t({ en: "Raising a hand", zh: "举手" }),
    lower_hand: t({ en: "Lowering a hand", zh: "放下手" }),
    get_status: t({ en: "Reading the book", zh: "看账本" }),
    set_reminder: t({ en: "Setting a reminder", zh: "设提醒" }),
    cancel_reminder: t({ en: "Cancelling a reminder", zh: "取消提醒" }),
    plan_session: t({ en: "Planning a session", zh: "安排开工" }),
    cancel_planned_session: t({
      en: "Cancelling a session",
      zh: "取消安排的开工",
    }),
    list_sessions: t({ en: "Past sessions", zh: "翻看往期" }),
    read_session: t({ en: "Past sessions", zh: "翻看往期" }),
    place_order: t({ en: "Placing an order", zh: "下单" }),
    propose_order: t({ en: "Proposing an order", zh: "提议订单" }),
    withdraw_order: t({ en: "Withdrawing an order", zh: "撤回订单" }),
    cancel_order: t({ en: "Cancelling an order", zh: "撤销订单" }),
    sign_off: t({ en: "Reviewing an order", zh: "审核订单" }),
    hire_analyst: t({ en: "Hiring", zh: "招分析师" }),
    dismiss_analyst: t({ en: "Dismissing", zh: "辞退分析师" }),
    write_case: t({ en: "Writing a case", zh: "写股票判断" }),
    write_own_case: t({ en: "Writing a case to own", zh: "写买入理由" }),
    write_watch_case: t({ en: "Writing a case to watch", zh: "写关注理由" }),
    write_pass_case: t({ en: "Writing a case to pass", zh: "写放弃理由" }),
    write_conclusion: t({ en: "Writing a conclusion", zh: "写股票判断的结论" }),
    get_cases: t({ en: "Reading the cases", zh: "看股票判断" }),
    score_case: t({ en: "Scoring a case", zh: "判定股票判断" }),
    write_view: t({ en: "Writing a view", zh: "写大判断" }),
    get_views: t({ en: "Reading the views", zh: "看大判断" }),
    score_view: t({ en: "Scoring a view", zh: "判定大判断" }),
    open_question: t({ en: "Opening a question", zh: "提出待查问题" }),
    update_question: t({ en: "Writing findings", zh: "写查到了什么" }),
    close_question: t({ en: "Closing a question", zh: "结束待查问题" }),
    get_questions: t({ en: "Reading the questions", zh: "看待查问题" }),
    write_cash_view: t({ en: "Writing a cash view", zh: "写现金判断" }),
    get_cash_views: t({ en: "Reading cash views", zh: "看现金判断" }),
    score_cash_view: t({ en: "Scoring a cash view", zh: "判定现金判断" }),
    write_screen: t({ en: "Setting the screen", zh: "设定筛选条件" }),
    get_screen: t({ en: "Running the screen", zh: "运行筛选" }),
    write_summary: t({ en: "Writing the summary", zh: "写小结" }),
    edit_text: t({ en: "Editing a text", zh: "改文字" }),
    look_at_page: t({ en: "Looking at the site", zh: "看网站" }),
    preview_summary: t({ en: "Checking the summary", zh: "预览小结" }),
    get_scoreboard: t({ en: "Reading the scoreboard", zh: "看记分牌" }),
    write_ideal_portfolio: t({ en: "Building from cash", zh: "从零搭组合" }),
    resolve_differences: t({ en: "Settling differences", zh: "处理差异" }),
  };
  const browsing = t({ en: "Using a browser", zh: "用浏览器" });
  return (tool) => {
    if (tool === null) return thinking;
    return labels[tool] ?? (isBrowserTool(tool) ? browsing : tool);
  };
}
