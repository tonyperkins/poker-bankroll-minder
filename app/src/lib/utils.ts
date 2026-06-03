import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// `cents` is integer minor units (see lib/money.ts). Whole-dollar amounts
// render without decimals (e.g. $200); anything with cents shows two (e.g.
// $12.50). Derived values like $/hr may be fractional cents — those show two.
export function formatCurrency(cents: number, currency = 'USD'): string {
  const dollars = cents / 100
  const hasFraction = Math.round(cents) % 100 !== 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(dollars)
}

export function formatDuration(hours: number): string {
  const totalMins = Math.round(hours * 60)
  const d = Math.floor(totalMins / (60 * 24))
  const h = Math.floor((totalMins % (60 * 24)) / 60)
  const m = totalMins % 60
  if (d > 0 && h === 0 && m === 0) return `${d}d`
  if (d > 0 && m === 0) return `${d}d ${h}h`
  if (d > 0) return `${d}d ${h}h ${m}m`
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}
