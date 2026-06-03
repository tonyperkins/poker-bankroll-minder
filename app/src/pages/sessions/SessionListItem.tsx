import { formatCurrency, formatDuration } from '@/lib/utils'
import { sessionProfit, sessionDurationHours } from '@/types'
import { toDollars } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { Session } from '@/types'

interface SessionListItemProps {
  session: Session
  venueName?: string
  gameLabel?: string
  onClick?: () => void
}

export function SessionListItem({ session, venueName, gameLabel, onClick }: SessionListItemProps) {
  const profit = sessionProfit(session)
  const duration = sessionDurationHours(session)
  const hourlyRate = (duration && duration > 0 && profit !== null) ? (profit / duration) : null

  const startDate = new Date(session.startedAt)
  const formattedDate = startDate.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })

  const isCash = session.kind === 'cash'
  const isEnded = !!session.endedAt

  // Derive total buy-in and result for the summary row (cents → dollars)
  const totalBuyIn = isCash
    ? toDollars(session.buyIns.reduce((s, b) => s + b.amount, 0))
    : toDollars((session as Extract<Session, { kind: 'tournament' }>).entries.reduce((s, e) => s + e.amount, 0))

  const resultAmount = isCash
    ? (session.cashOut !== undefined ? toDollars(session.cashOut) : null)
    : toDollars((session as Extract<Session, { kind: 'tournament' }>).payout?.amount ?? 0)

  return (
    <div
      className={cn(
        "w-full rounded-xl bg-[#1E1E24]/60 pt-3 pb-2.5 px-3.5 pl-3 border border-[var(--color-border)]/40 transition-colors active:bg-[#1E1E24] flex flex-col gap-1.5 text-left",
        isCash ? "border-l-4 border-l-[#22c55e]" : "border-l-4 border-l-[#e6b65c]",
        onClick && "cursor-pointer"
      )}
      onClick={onClick}
    >
      {/* Row 1: Venue Title (Spans full width) */}
      <h3 className="w-full text-base font-bold text-white tracking-wide truncate">
        {venueName ?? '—'}
      </h3>

      {/* Rows 2 & 3: Columns below the venue */}
      <div className="flex justify-between items-end w-full gap-4">
        {/* Left Column: Game specs, buy-in summary & date */}
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <p className="text-xs font-semibold text-[#8b92a9] truncate">
            {gameLabel ?? '—'}
          </p>

          {/* Buy-in / cash-out summary — only for completed sessions */}
          {isEnded && (
            <p className="text-[11px] font-semibold text-[#52525B] truncate">
              <span className="text-[#71717A]">▼</span>{' '}
              {formatCurrency(totalBuyIn)}
              {resultAmount !== null && (
                <>
                  {'  ·  '}
                  <span className="text-[#71717A]">▲</span>{' '}
                  {formatCurrency(resultAmount)}
                </>
              )}
            </p>
          )}

          <p className="text-xs font-semibold text-[#71717A] truncate">
            {formattedDate}{duration !== null ? ` · ${formatDuration(duration)}` : ''}
          </p>
        </div>

        {/* Right Column: Profit & hourly rate */}
        <div className="text-right shrink-0 flex flex-col gap-0.5 justify-end">
          {session.endedAt && profit !== null ? (
            <>
              <span className={cn(
                'text-lg font-extrabold tracking-tight leading-none',
                profit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
              )}>
                {profit >= 0 ? '+' : ''}{formatCurrency(profit)}
              </span>
              {hourlyRate !== null && (
                <span className="text-xs text-[#8b92a9] font-semibold font-mono mt-0.5">
                  {formatCurrency(hourlyRate)}/hr
                </span>
              )}
            </>
          ) : (
            <span className="text-sm font-bold text-[#00A3FF] leading-none">Active</span>
          )}
        </div>
      </div>
    </div>
  )
}
