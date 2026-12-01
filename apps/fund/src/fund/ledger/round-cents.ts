export function roundCents(amount: number): number {
  const cents = Math.round(Math.abs(amount) * 100 + 1e-7);
  return cents === 0 ? 0 : (Math.sign(amount) * cents) / 100;
}
