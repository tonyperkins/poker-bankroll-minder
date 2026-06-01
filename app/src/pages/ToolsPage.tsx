import { useState } from 'react'
import { Menu, Calculator } from 'lucide-react'

export function ToolsPage() {
  const [board, setBoard] = useState('')
  const [hand, setHand] = useState('')

  return (
    <div className="flex flex-col gap-6 p-5">
      {/* Header */}
      <div className="flex items-start gap-3 mt-1">
        <button className="icon-btn mt-1 text-white hover:bg-white/10">
          <Menu size={24} />
        </button>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
            Poker Tools
          </h1>
          <p className="text-xs font-semibold text-[#A1A1AA]">
            Useful calculators and statistics
          </p>
        </div>
      </div>

      {/* Calculator Tool Card */}
      <div className="rounded-2xl bg-[#13131A] p-5 border border-white/5 shadow-xl flex flex-col gap-4">
        <div className="flex items-center gap-2 text-white">
          <Calculator size={20} className="text-[#00A3FF]" />
          <h2 className="text-base font-bold">Odds Calculator</h2>
        </div>
        
        <p className="text-xs text-[#A1A1AA]">
          Input your starting hand and current board cards to calculate outs and winning equities.
        </p>

        <div className="flex flex-col gap-3.5 mt-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Your Hand</label>
            <input
              type="text"
              placeholder="e.g. As Kd"
              value={hand}
              onChange={e => setHand(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-bold placeholder-[#3F3F46]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Flop / Turn / River Board</label>
            <input
              type="text"
              placeholder="e.g. Th 9s 2c"
              value={board}
              onChange={e => setBoard(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-bold placeholder-[#3F3F46]"
            />
          </div>
        </div>

        <button className="w-full rounded-xl bg-[#00A3FF] hover:bg-[#008CE0] py-3 text-xs font-bold text-white transition-all shadow-md mt-2">
          Calculate Equity
        </button>
      </div>

      {/* M-Ratio Card */}
      <div className="rounded-2xl bg-[#13131A] p-5 border border-white/5 shadow-md flex flex-col gap-2">
        <p className="text-xs font-bold text-[#71717A] uppercase tracking-wider">M-Ratio (Tournament Utility)</p>
        <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
          Quickly compute your tournament cost-orbit metrics based on starting blinds, antes, and active players.
        </p>
      </div>
    </div>
  )
}
export default ToolsPage
