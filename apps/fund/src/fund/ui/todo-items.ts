import type {
  CancelledOrderView,
  TicketView,
  TodoView,
} from "../views/load-desk.ts";

/** One item of the to-do list. An order keeps its key when it changes list. */
export type TodoItem = { key: string } & (
  | { kind: "ticket"; order: TicketView }
  | { kind: "cancelled"; order: CancelledOrderView }
  | { kind: "waiting"; order: TodoView["waiting"][number] }
  | { kind: "dividend"; dividend: TodoView["dividends"][number] }
  | { kind: "split"; split: TodoView["splits"][number] }
);

const orderKey = (order: { id: string }) => `order:${order.id}`;

const ticketItem = (order: TicketView): TodoItem => ({
  kind: "ticket",
  key: orderKey(order),
  order,
});

type TodoLists = Omit<TodoView, "agentNames">;

/** The items of the to-do list: what the user has to act on, what is not to be placed yet, and the orders past their last day. */
export function todoItems(todo: Readonly<TodoLists>) {
  const toDo: TodoItem[] = [
    ...todo.cancelled.map((order) => ({
      kind: "cancelled" as const,
      key: orderKey(order),
      order,
    })),
    ...todo.open.map(ticketItem),
    ...todo.splits.map((split) => ({
      kind: "split" as const,
      key: `split:${split.symbol}:${split.date}`,
      split,
    })),
    ...todo.dividends.map((dividend) => ({
      kind: "dividend" as const,
      key: `dividend:${dividend.symbol}:${dividend.exDate}`,
      dividend,
    })),
  ];
  const notYet: TodoItem[] = todo.waiting.map((order) => ({
    kind: "waiting",
    key: orderKey(order),
    order,
  }));
  return { toDo, notYet, ended: todo.pastLastDay.map(ticketItem) };
}
