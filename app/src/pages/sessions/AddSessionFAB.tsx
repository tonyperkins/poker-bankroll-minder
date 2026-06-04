import { Plus, X, Play, FileText, Clock, Award } from 'lucide-react'

interface AddSessionFABProps {
  onNewActiveSession: () => void
  onNewPlayedSession: () => void
  onPurchaseTime: () => void
  onPurchaseMembership: () => void
  isOpen: boolean
  onToggle: () => void
}

export function AddSessionFAB({
  onNewActiveSession,
  onNewPlayedSession,
  onPurchaseTime,
  onPurchaseMembership,
  isOpen,
  onToggle,
}: AddSessionFABProps) {

  return (
    <>
      {/* Dark dim overlay when menu is open */}
      {isOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm transition-opacity duration-300"
          onClick={onToggle}
        />
      )}

      {/* Floating Action Menu — anchored above nav bar center */}
      <div className="fixed bottom-[14px] left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 safe-area-pb">
        {isOpen && (
          <div className="flex flex-col items-center gap-2.5 mb-1.5 animate-in fade-in slide-in-from-bottom-8 duration-200">
            {/* New active session (top — most left) */}
            <div className="relative flex items-center justify-center w-11" style={{ transform: 'translateX(80px)' }}>
              <span className="absolute right-[calc(100%+10px)] rounded-full bg-zinc-900/95 border border-white/10 backdrop-blur-md px-3 py-1 text-[15px] font-bold tracking-wider text-zinc-100 shadow-xl shadow-black/40 whitespace-nowrap uppercase">
                Active
              </span>
              <button
                onClick={() => {
                  onNewActiveSession()
                  onToggle()
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-[#11998e] to-[#38ef7d] text-white shadow-lg shadow-green-500/25 border border-white/15 transition-all hover:scale-105 active:scale-95"
              >
                <Play size={16} className="fill-current ml-0.5" />
              </button>
            </div>

            {/* New played session */}
            <div className="relative flex items-center justify-center w-11" style={{ transform: 'translateX(52px)' }}>
              <span className="absolute right-[calc(100%+10px)] rounded-full bg-zinc-900/95 border border-white/10 backdrop-blur-md px-3 py-1 text-[15px] font-bold tracking-wider text-zinc-100 shadow-xl shadow-black/40 whitespace-nowrap uppercase">
                Played
              </span>
              <button
                onClick={() => {
                  onNewPlayedSession()
                  onToggle()
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-[#0052D4] via-[#4364F7] to-[#6FB1FC] text-white shadow-lg shadow-blue-500/25 border border-white/15 transition-all hover:scale-105 active:scale-95"
              >
                <Plus size={20} />
              </button>
            </div>

            {/* Purchase Time */}
            <div className="relative flex items-center justify-center w-11" style={{ transform: 'translateX(28px)' }}>
              <span className="absolute right-[calc(100%+10px)] rounded-full bg-zinc-900/95 border border-white/10 backdrop-blur-md px-3 py-1 text-[15px] font-bold tracking-wider text-zinc-100 shadow-xl shadow-black/40 whitespace-nowrap uppercase">
                Time
              </span>
              <button
                onClick={() => {
                  onPurchaseTime()
                  onToggle()
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-[#f857a6] to-[#ff5858] text-white shadow-lg shadow-rose-500/25 border border-white/15 transition-all hover:scale-105 active:scale-95"
              >
                <Clock size={18} />
              </button>
            </div>

            {/* Purchase Membership */}
            <div className="relative flex items-center justify-center w-11" style={{ transform: 'translateX(10px)' }}>
              <span className="absolute right-[calc(100%+10px)] rounded-full bg-zinc-900/95 border border-white/10 backdrop-blur-md px-3 py-1 text-[15px] font-bold tracking-wider text-zinc-100 shadow-xl shadow-black/40 whitespace-nowrap uppercase">
                Membership
              </span>
              <button
                onClick={() => {
                  onPurchaseMembership()
                  onToggle()
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-[#7F00FF] to-[#E100FF] text-white shadow-lg shadow-purple-500/25 border border-white/15 transition-all hover:scale-105 active:scale-95"
              >
                <Award size={18} />
              </button>
            </div>

            {/* New note (bottom — closest to center) */}
            <div className="relative flex items-center justify-center w-11" style={{ transform: 'translateX(0px)' }}>
              <span className="absolute right-[calc(100%+10px)] rounded-full bg-zinc-900/95 border border-white/10 backdrop-blur-md px-3 py-1 text-[15px] font-bold tracking-wider text-zinc-100 shadow-xl shadow-black/40 whitespace-nowrap uppercase">
                Note
              </span>
              <button
                onClick={() => onToggle()}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-[#FF4B2B] to-[#FF416C] text-white shadow-lg shadow-orange-500/25 border border-white/15 transition-all hover:scale-105 active:scale-95"
              >
                <FileText size={18} />
              </button>
            </div>
          </div>
        )}

        {/* Close button shown above the menu options when open — overlaying green + exactly */}
        {isOpen && (
          <button
            onClick={onToggle}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-[#FF416C] to-[#FF4B2B] text-white shadow-xl shadow-red-500/25 border border-white/15 transition-all duration-300 hover:rotate-90 active:scale-90"
          >
            <X size={18} />
          </button>
        )}
      </div>
    </>
  )
}
