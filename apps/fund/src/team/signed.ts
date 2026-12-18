/** A figure with one decimal, and a plus sign when it is above zero. */
export function signed(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
}
