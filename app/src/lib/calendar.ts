export type DateRangePreset = 'all' | '1d' | '7d' | '30d' | '60d' | '90d' | 'ytd' | 'this_month' | 'last_month' | 'this_year' | 'last_year' | 'custom'

export function localDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function computePresetDates(preset: DateRangePreset, now = new Date()) {
  const today = localDate(now)
  const year = now.getFullYear()
  const month = now.getMonth()
  switch (preset) {
    case '1d':
    case '7d':
    case '30d':
    case '60d':
    case '90d': {
      const start = new Date(year, month, now.getDate() - Number.parseInt(preset, 10) + 1)
      return { startDate: localDate(start), endDate: today }
    }
    case 'this_month':
      return { startDate: localDate(new Date(year, month, 1)), endDate: today }
    case 'last_month':
      return { startDate: localDate(new Date(year, month - 1, 1)), endDate: localDate(new Date(year, month, 0)) }
    case 'ytd':
    case 'this_year':
      return { startDate: `${year}-01-01`, endDate: today }
    case 'last_year':
      return { startDate: `${year - 1}-01-01`, endDate: `${year - 1}-12-31` }
    default:
      return { startDate: '', endDate: '' }
  }
}
