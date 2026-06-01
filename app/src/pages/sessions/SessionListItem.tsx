import { formatCurrency } from '@/lib/utils'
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

  // Double check if buyIns is fully missing during re-sync renders
  console.log("Rendering Session:", session.id, "Type:", session.type, "Profit:", profit, "buyIns:", (session as any).buyIns)

  return (
    <div 
      className={cn(
        "flex w-full items-center justify-between rounded-xl bg-[#1E1E24]/60 p-4 border border-[var(--color-border)]/40 transition-colors active:bg-[#1E1E24]",
        onClick && "cursor-pointer"
      )} 
      onClick={onClick}
    >
      <div className="flex flex-col gap-1.5 items-start">
        <div className="flex items-center gap-2">
          {/* Format/Stakes Label Badge */}
          <span className="rounded bg-[#3F3F46]/50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            {session.type}
          </span>
          <span className="text-xs font-semibold text-[#A1A1AA]">
            {gameLabel ?? '—'}
          </span>
        </div>
        <p className="text-base font-bold text-white tracking-wide">
          {venueName ?? '—'}
        </p>
      </div>

      <div className="text-right">
        {session.endedAt && profit !== null ? (
          <p className={cn(
            'text-lg font-extrabold tracking-tight',
            profit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
          )}>
            {profit >= 0 ? '+' : ''}{formatCurrency(profit)}
          </p>
        ) : (
          <p className="text-sm font-semibold text-[#00A3FF]">Active</p>
        )}
        <div className="flex items-center justify-end gap-1.5 mt-0.5 text-xs text-[#71717A]">
          <span>{new Date(session.startedAt).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' })}</span>
          {duration !== null && (
            <>
              <span>·</span>
              <span>{duration.toFixed(1)} hrs</span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
