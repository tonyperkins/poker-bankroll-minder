import { formatCurrency, formatDuration } from '@/lib/utils'
import { sessionProfit, sessionDurationHours } from '@/types'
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

  // Raw cents — formatCurrency handles display conversion
  const totalBuyIn = isCash
    ? session.buyIns.reduce((s, b) => s + b.amount, 0)
    : (session as Extract<Session, { kind: 'tournament' }>).entries.reduce((s, e) => s + e.amount, 0)

  const resultAmount = isCash
    ? (session.cashOut !== undefined ? session.cashOut : null)
    : ((session as Extract<Session, { kind: 'tournament' }>).payout?.amount ?? 0)

  const inLabel  = isCash ? 'Buy-in' : 'Entries'
  const outLabel = isCash ? 'Cash-out' : 'Payout'

  return (
    <div
      className={cn(
        "w-full rounded-xl bg-[#1E1E24]/60 pt-3 pb-0 px-3.5 pl-3 border border-[var(--color-border)]/40 transition-colors active:bg-[#1E1E24] flex flex-col gap-1.5 text-left overflow-hidden",
        isCash ? "border-l-4 border-l-[#22c55e]" : "border-l-4 border-l-[#e6b65c]",
        onClick && "cursor-pointer"
      )}
      onClick={onClick}
    >
      {/* Row 1: Venue */}
      <h3 className="w-full text-base font-bold text-white tracking-wide truncate">
        {venueName ?? '—'}
      </h3>

      {/* Row 2: Game + date (left) | Profit + rate (right) */}
      <div className="flex justify-between items-end w-full gap-4 pb-2.5">
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <p className="text-xs font-semibold text-[#8b92a9] truncate">
            {gameLabel ?? '—'}
          </p>
          <p className="text-xs font-semibold text-[#71717A] truncate">
            {formattedDate}{duration !== null ? ` · ${formatDuration(duration)}` : ''}
          </p>
        </div>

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

      {/* Footer: buy-in / cash-out — full width, larger, only for ended sessions */}
      {isEnded && (
        <div className="border-t border-white/5 flex items-center justify-between px-0.5 py-2">
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">{inLabel}</span>
            <span className="text-xs font-bold text-[#71717A]">{formatCurrency(totalBuyIn)}</span>
          </div>
          {resultAmount !== null && (
            <div className="flex items-baseline gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">{outLabel}</span>
              <span className="text-xs font-bold text-[#8b92a9]">{formatCurrency(resultAmount)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
