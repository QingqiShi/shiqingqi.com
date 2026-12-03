import type {
  CancelledOrderView,
  DeskView,
  TicketView,
} from "../views/load-desk.ts";

/** One item of the Desk's list. An order keeps its key when it changes list. */
export type TodoItem = { key: string } & (
  | { kind: "ticket"; order: TicketView }
  | { kind: "cancelled"; order: CancelledOrderView }
  | { kind: "waiting"; order: DeskView["waiting"][number] }
  | { kind: "dividend"; dividend: DeskView["dividends"][number] }
  | { kind: "split"; split: DeskView["splits"][number] }
);

const orderKey = (order: { id: string }) => `order:${order.id}`;

const ticketItem = (order: TicketView): TodoItem => ({
  kind: "ticket",
  key: orderKey(order),
  order,
});

type TodoLists = Pick<
  DeskView,
  "open" | "cancelled" | "waiting" | "pastLastDay" | "dividends" | "splits"
>;

/** The items of the Desk's list: what the owner has to act on, what is not to be placed yet, and the orders past their last day. */
export function todoItems(desk: Readonly<TodoLists>) {
  const toDo: TodoItem[] = [
    ...desk.cancelled.map((order) => ({
      kind: "cancelled" as const,
      key: orderKey(order),
      order,
    })),
    ...desk.open.map(ticketItem),
    ...desk.splits.map((split) => ({
      kind: "split" as const,
      key: `split:${split.symbol}:${split.date}`,
      split,
    })),
    ...desk.dividends.map((dividend) => ({
      kind: "dividend" as const,
      key: `dividend:${dividend.symbol}:${dividend.exDate}`,
      dividend,
    })),
  ];
  const notYet: TodoItem[] = desk.waiting.map((order) => ({
    kind: "waiting",
    key: orderKey(order),
    order,
  }));
  return { toDo, notYet, ended: desk.pastLastDay.map(ticketItem) };
}
