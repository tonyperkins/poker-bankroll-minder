import { formatCurrency } from '@/lib/utils'
import { cn } from '@/lib/utils'
import type { GroupProfit } from '@/lib/analytics'

interface ProfitBreakdownCardProps {
  title: string
  groups: GroupProfit[]
  emptyLabel?: string
}

export function ProfitBreakdownCard({ title, groups, emptyLabel = 'No data yet' }: ProfitBreakdownCardProps) {
  const maxAbs = Math.max(1, ...groups.map((g) => Math.abs(g.profit)))

  return (
    <div className="rounded-2xl bg-[#13131A] p-5 border border-white/5 shadow-md flex flex-col gap-4">
      <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#D4D4D8]">{title}</h2>

      {groups.length === 0 ? (
        <p className="text-sm text-[#D4D4D8]">{emptyLabel}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g) => {
            const pos = g.profit >= 0
            const widthPct = (Math.abs(g.profit) / maxAbs) * 100
            return (
              <div key={g.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-white truncate pr-2">{g.label}</span>
                  <span className={cn('font-extrabold tabular-nums', pos ? 'text-[#4ADE80]' : 'text-[#F87171]')}>
                    {pos ? '+' : ''}{formatCurrency(g.profit)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-white/5 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full', pos ? 'bg-[#4ADE80]' : 'bg-[#F87171]')}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-[#A1A1AA] w-14 text-right">
                    {g.sessions} {g.sessions === 1 ? 'session' : 'sessions'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
