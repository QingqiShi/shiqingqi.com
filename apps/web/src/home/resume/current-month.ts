import { monthIndex } from "./month-index.ts";

/** Today as a `monthIndex`, with the part of the month that has passed. */
export function currentMonth() {
  const today = new Date();
  const [year, month] = [today.getFullYear(), today.getMonth() + 1];
  const days = new Date(year, month, 0).getDate();
  return monthIndex(year, month) + today.getDate() / days;
}
