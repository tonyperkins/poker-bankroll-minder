import { useState } from 'react'
import { Plus, X, Play, FileText, Clock, Award } from 'lucide-react'

interface AddSessionFABProps {
  onNewActiveSession: () => void
  onNewPlayedSession: () => void
  onPurchaseTime: () => void
  onPurchaseMembership: () => void
}

export function AddSessionFAB({ 
  onNewActiveSession, 
  onNewPlayedSession,
  onPurchaseTime,
  onPurchaseMembership
}: AddSessionFABProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      {/* Dark dim overlay when menu is open */}
      {isOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/60 transition-opacity duration-200"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Floating Action Menu */}
      <div className="fixed bottom-24 right-4 z-50 flex flex-col items-end gap-3">
        {isOpen && (
          <div className="flex flex-col items-end gap-3 mb-1 animate-in fade-in slide-in-from-bottom-5 duration-150">
            {/* New played session */}
            <div className="flex items-center gap-3">
              <span className="rounded bg-black/80 px-2 py-1 text-xs font-bold text-white shadow">
                New played session
              </span>
              <button
                onClick={() => {
                  onNewPlayedSession()
                  setIsOpen(false)
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#00A3FF] text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
              >
                <Plus size={20} />
              </button>
            </div>

            {/* New active session */}
            <div className="flex items-center gap-3">
              <span className="rounded bg-black/80 px-2 py-1 text-xs font-bold text-white shadow">
                New active session
              </span>
              <button
                onClick={() => {
                  onNewActiveSession()
                  setIsOpen(false)
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#00A3FF] text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
              >
                <Play size={18} className="fill-current ml-0.5" />
              </button>
            </div>

            {/* Purchase Time */}
            <div className="flex items-center gap-3">
              <span className="rounded bg-black/80 px-2 py-1 text-xs font-bold text-white shadow">
                Purchase time
              </span>
              <button
                onClick={() => {
                  onPurchaseTime()
                  setIsOpen(false)
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F59E0B] text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
              >
                <Clock size={18} />
              </button>
            </div>

            {/* Purchase Membership */}
            <div className="flex items-center gap-3">
              <span className="rounded bg-black/80 px-2 py-1 text-xs font-bold text-white shadow">
                Purchase membership
              </span>
              <button
                onClick={() => {
                  onPurchaseMembership()
                  setIsOpen(false)
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#8B5CF6] text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
              >
                <Award size={18} />
              </button>
            </div>

            {/* New note */}
            <div className="flex items-center gap-3">
              <span className="rounded bg-black/80 px-2 py-1 text-xs font-bold text-white shadow">
                New note
              </span>
              <button
                onClick={() => setIsOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#52B6FF] text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
              >
                <FileText size={18} />
              </button>
            </div>
          </div>
        )}

        {/* Main Trigger Button */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={`flex h-14 w-14 items-center justify-center rounded-full text-white shadow-xl transition-all duration-200 active:scale-90 ${
            isOpen ? 'bg-[#4ADE80] rotate-180' : 'bg-[#22C55E] hover:bg-[#16A34A]'
          }`}
        >
          {isOpen ? <X size={24} /> : <Plus size={24} />}
        </button>
      </div>
    </>
  )
}
