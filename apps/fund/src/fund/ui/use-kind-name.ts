import { t } from "@tuja/i18n";

/** The kind of an entry of the message log in plain words; a kind the runner made up shows as it is. */
export function useKindName(): (kind: string) => string {
  const names: Record<string, string> = {
    statement: t({ en: "Statement", zh: "发言" }),
    said: t({ en: "At the meeting", zh: "会上发言" }),
    reply: t({ en: "Reply", zh: "回复" }),
    private_message: t({ en: "Private message", zh: "私信" }),
    report: t({ en: "Report", zh: "汇报" }),
    note: t({ en: "Work note", zh: "工作小结" }),
    hand: t({ en: "Raised a hand", zh: "举手" }),
    hand_down: t({ en: "Lowered a hand", zh: "放下手" }),
    meeting_start: t({ en: "Opened the meeting", zh: "开会" }),
    meeting_end: t({ en: "Ended the meeting", zh: "散会" }),
    opened: t({ en: "Began", zh: "开工" }),
    resumed: t({ en: "Resumed", zh: "继续工作" }),
    interrupted: t({ en: "Interrupted", zh: "中断" }),
    abandoned: t({ en: "Not finished", zh: "未开完" }),
    closed: t({ en: "Ended", zh: "结束" }),
    unsolved: t({ en: "Could not work", zh: "没能工作" }),
    hired: t({ en: "Hired", zh: "聘用" }),
    dismissed: t({ en: "Dismissed", zh: "辞退" }),
    reminder_cancelled: t({ en: "Cancelled a reminder", zh: "取消提醒" }),
  };
  return (kind) => names[kind] ?? kind;
}
