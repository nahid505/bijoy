// A rented mill party's balance: opening + billed − paid. Positive = the party owes (due),
// negative = the party has paid ahead (advance / credit). An advance is never hidden as 0.

export function splitBalance(net: number) {
  const n = Math.round(net * 100) / 100;
  return { net: n, due: n > 0 ? n : 0, advance: n < 0 ? -n : 0 };
}
