import { t } from "@tuja/i18n";
import {
  useToast,
  type ToastOptions,
} from "@tuja/ui/components/toast-provider";
import { AssistantApiError } from "../http/assistant-api-error.ts";
import { assistantFetch } from "../http/assistant-fetch.ts";
import type { DateLocale } from "../shell/write-date.ts";
import { formatTimeBlockTime } from "./format-day.ts";
import { patchRow, type TodoRows } from "./patch-row.ts";
import {
  isOpen,
  timeBlockIsAhead,
  type CalendarTimeBlock,
} from "./to-todo-item-data.ts";
import type { TodoStore, WordedToast } from "./todo-store-provider.tsx";
import type { RunTodoOp } from "./use-optimistic-todos.ts";

/** The ids of the to-dos whose event the server removed from the calendar when it closed or deleted them. */
async function freedTimeBlocksIn(response: Response) {
  if (response.status === 204) return [];
  const body = (await response.json()) as { freed?: string[] };
  return body.freed ?? [];
}

function timeBlockPath(id: string) {
  return `/api/todos/${id}/calendar`;
}

/** Makes the request that puts time on the calendar. A retry sends the same `name`, so it creates no second event. */
function timeBlockAdd(id: string, time: CalendarTimeBlock) {
  const name = crypto.randomUUID();
  return () =>
    assistantFetch(timeBlockPath(id), {
      method: "POST",
      body: JSON.stringify({ name, time }),
    });
}

export function useTodoTimeBlockActions({
  rows,
  run,
  today,
  locale,
  timeZone,
}: {
  rows: TodoRows;
  run: RunTodoOp;
  today: string;
  locale: DateLocale;
  timeZone: string;
}) {
  const showToast = useToast();
  const copy = {
    failed: t({
      en: "That did not save, so it is back as it was.",
      zh: "没有保存成功，已恢复原样。",
    }),
    retry: t({ en: "Try again", zh: "重试" }),
    undo: t({ en: "Undo", zh: "撤销" }),
    timeBlockAdded: t({
      en: "On your calendar: {time}",
      zh: "已加入日历：{time}",
    }),
    timeBlockAddedTo: t({
      en: "On “{calendar}”: {time}",
      zh: "已加入“{calendar}”：{time}",
    }),
    timeBlockMoved: t({
      en: "Moved on your calendar: {time}",
      zh: "已在日历上改到：{time}",
    }),
    timeBlockRemoved: t({
      en: "Took {time} off your calendar",
      zh: "已从日历上移除 {time}",
    }),
    timeBlockAdopted: t({
      en: "This now shows what your calendar holds",
      zh: "这里现在显示日历上的内容",
    }),
    timeBlockChanged: t({
      en: "It changed in your calendar, so nothing was overwritten",
      zh: "它在日历里被改过，所以没有覆盖",
    }),
    useCalendarTime: t({ en: "Use the calendar’s", zh: "以日历为准" }),
    timeBlockGone: t({
      en: "That event is no longer on your calendar",
      zh: "这个日程已经不在日历上了",
    }),
    calendarSilent: t({
      en: "Your calendar did not answer, so nothing changed",
      zh: "日历没有响应，所以没有任何更改",
    }),
    noCalendar: t({
      en: "There is no calendar to add it to",
      zh: "没有可以添加到的日历",
    }),
    timeBlockOver: t({ en: "That time has passed", zh: "这个时间已经过去了" }),
    afterFreed: t({ en: "{change}. {calendar}", zh: "{change}。{calendar}" }),
    timeBlockFreed: t({
      en: "{time} is free on your calendar",
      zh: "日历上的 {time} 已空出",
    }),
    timeBlocksFreed: t({
      en: "{count} times are free on your calendar",
      zh: "日历上的 {count} 段时间已空出",
    }),
    closeSilent: t({
      en: "Your calendar did not answer, so the to-do is still open. Try again later.",
      zh: "日历没有响应，待办没有关闭，请稍后再试。",
    }),
    deleteSilent: t({
      en: "Your calendar did not answer, so the to-do was not deleted. Try again later.",
      zh: "日历没有响应，待办没有删除，请稍后再试。",
    }),
    reconnectCalendar: t({
      en: "Reconnect your calendar first: the to-do holds time on it.",
      zh: "请重新连接日历：这个待办在日历上占着时间。",
    }),
  };

  const timeBlockText = (timeBlock: CalendarTimeBlock) =>
    formatTimeBlockTime(timeBlock, { today, locale, timeZone });

  function calendarDenialToast(
    error: unknown,
    retry: () => void,
    takeCalendarTime?: () => void,
  ): ToastOptions {
    switch (error instanceof AssistantApiError ? error.code : null) {
      case "calendar-changed":
        return {
          message: copy.timeBlockChanged,
          action: takeCalendarTime && {
            label: copy.useCalendarTime,
            onAction: takeCalendarTime,
          },
        };
      case "calendar-gone":
        return { message: copy.timeBlockGone };
      case "no-calendar":
        return { message: copy.noCalendar };
      case "time-block-over":
        return { message: copy.timeBlockOver };
      case "calendar-unreachable":
        return {
          message: copy.calendarSilent,
          action: { label: copy.retry, onAction: retry },
        };
      default:
        return {
          message: copy.failed,
          action: { label: copy.retry, onAction: retry },
        };
    }
  }

  function takeCalendarTime(id: string) {
    run(
      (list) => list,
      async () => {
        await assistantFetch(timeBlockPath(id), { method: "PATCH" });
        showToast({ message: copy.timeBlockAdopted });
      },
      calendarDenialToast,
    );
  }

  /** Puts `timeBlock` on the calendar when `earlier` is null, moves `earlier` to `timeBlock` when both are set, and takes `earlier` off the calendar when `timeBlock` is null. */
  function writeTimeBlock(
    id: string,
    timeBlock: CalendarTimeBlock | null,
    earlier: CalendarTimeBlock | null,
    onSaved?: (response: Response) => Promise<void>,
  ) {
    const send = timeBlock
      ? earlier
        ? () =>
            assistantFetch(timeBlockPath(id), {
              method: "PUT",
              body: JSON.stringify(timeBlock),
            })
        : timeBlockAdd(id, timeBlock)
      : () => assistantFetch(timeBlockPath(id), { method: "DELETE" });
    run(
      patchRow(id, { calendarTimeBlock: timeBlock }),
      async () => {
        await onSaved?.(await send());
      },
      (error, retry) =>
        calendarDenialToast(error, retry, () => {
          takeCalendarTime(id);
        }),
    );
  }

  /** Runs `writeTimeBlock`, then shows a toast that says what it did. The toast has an Undo unless the earlier time has already started. */
  function changeTimeBlock(
    id: string,
    timeBlock: CalendarTimeBlock | null,
    earlier: CalendarTimeBlock | null,
  ) {
    writeTimeBlock(id, timeBlock, earlier, async (response) => {
      let message = timeBlock
        ? copy.timeBlockMoved.replace("{time}", timeBlockText(timeBlock))
        : earlier
          ? copy.timeBlockRemoved.replace("{time}", timeBlockText(earlier))
          : "";
      if (timeBlock && !earlier) {
        const { calendar } = (await response.json()) as {
          calendar: string | null;
        };
        message = calendar
          ? copy.timeBlockAddedTo
              .replace("{calendar}", calendar)
              .replace("{time}", timeBlockText(timeBlock))
          : copy.timeBlockAdded.replace("{time}", timeBlockText(timeBlock));
      }
      showToast({
        message,
        action:
          earlier === null || timeBlockIsAhead(earlier, Date.now())
            ? {
                label: copy.undo,
                onAction: () => {
                  writeTimeBlock(id, earlier, timeBlock);
                },
              }
            : undefined,
      });
    });
  }

  /**
   * Handles the calendar time of to-dos that a close or delete ends. The server
   * frees that time together with the change, or refuses the change. `tell`
   * shows what was freed, in place of the change's own toast. `addBack` puts the
   * time back, for the Undo. `denialToast` says why the change did not happen.
   */
  function timeBlockRelease(held: TodoRows, change: "close" | "delete") {
    const ahead = held.flatMap(({ id, calendarTimeBlock }) =>
      calendarTimeBlock && timeBlockIsAhead(calendarTimeBlock, Date.now())
        ? [{ id, timeBlock: calendarTimeBlock }]
        : [],
    );
    let freed: readonly string[] = [];
    let undone = false;
    return {
      tell: async (response: Response, worded: WordedToast) => {
        freed = await freedTimeBlocksIn(response);
        const timeBlocks = ahead.filter(({ id }) => freed.includes(id));
        if (undone || timeBlocks.length === 0) return;
        const calendar =
          timeBlocks.length === 1
            ? copy.timeBlockFreed.replace(
                "{time}",
                timeBlockText(timeBlocks[0].timeBlock),
              )
            : copy.timeBlocksFreed.replace(
                "{count}",
                String(timeBlocks.length),
              );
        showToast({
          ...worded,
          message: copy.afterFreed
            .replace("{change}", worded.message)
            .replace("{calendar}", calendar),
        });
      },
      addBack: () => {
        undone = true;
        for (const { id, timeBlock } of ahead) {
          const send = timeBlockAdd(id, timeBlock);
          run(
            patchRow(id, { calendarTimeBlock: timeBlock }),
            () => (freed.includes(id) ? send() : Promise.resolve()),
            calendarDenialToast,
          );
        }
      },
      denialToast: (error: unknown, retry: () => void): ToastOptions => {
        switch (error instanceof AssistantApiError ? error.code : null) {
          case "calendar-unreachable":
            return {
              message:
                change === "close" ? copy.closeSilent : copy.deleteSilent,
              action: { label: copy.retry, onAction: retry },
            };
          case "calendar-disconnected":
            return { message: copy.reconnectCalendar };
          default:
            return {
              message: copy.failed,
              action: { label: copy.retry, onAction: retry },
            };
        }
      },
    };
  }

  const actions: Pick<TodoStore, "setTimeBlock" | "removeTimeBlock"> = {
    setTimeBlock: (id, timeBlock) => {
      changeTimeBlock(
        id,
        timeBlock,
        rows.find((row) => row.id === id)?.calendarTimeBlock ?? null,
      );
    },
    removeTimeBlock: (id) => {
      const row = rows.find((entry) => entry.id === id);
      if (!row?.calendarTimeBlock) return;
      if (isOpen(row)) {
        changeTimeBlock(id, null, row.calendarTimeBlock);
        return;
      }
      const message = copy.timeBlockRemoved.replace(
        "{time}",
        timeBlockText(row.calendarTimeBlock),
      );
      writeTimeBlock(id, null, row.calendarTimeBlock, () => {
        showToast({ message });
        return Promise.resolve();
      });
    },
  };
  return { ...actions, timeBlockRelease };
}

export type ReleaseTimeBlocks = ReturnType<
  typeof useTodoTimeBlockActions
>["timeBlockRelease"];
