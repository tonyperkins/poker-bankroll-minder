// ---------------------------------------------------------------------------
// Money is stored as integer minor units (cents) everywhere it gets summed:
// buy-ins, entries, expenses, cash-out, payout, financial-transaction amount,
// and venue hourly rate. Integer arithmetic is exact — currency never
// float-accumulates or drifts (spec §12).
//
// Exception: GameConfig.stakes stays in dollars. Stakes are configuration
// values shown directly (the "1/2/5" label) and never summed, so there is no
// drift risk, and keeping them decimal supports fractional blinds cleanly.
// ---------------------------------------------------------------------------

/** Dollars (possibly fractional) → integer cents. */
export function toCents(dollars: number): number {
  return Math.round(dollars * 100)
}

/** Integer cents → dollars (for CSV/number output). */
export function toDollars(cents: number): number {
  return cents / 100
}

/** Parse a user-typed dollar string to integer cents. null if not a number. */
export function parseCents(input: string): number | null {
  const n = parseFloat(input)
  if (isNaN(n)) return null
  return Math.round(n * 100)
}

/** Cents → a string suitable for prefilling a dollar number input (no trailing .0). */
export function centsToInput(cents: number | undefined | null): string {
  if (cents === undefined || cents === null) return ''
  const d = cents / 100
  return Number.isInteger(d) ? String(d) : d.toFixed(2)
}
