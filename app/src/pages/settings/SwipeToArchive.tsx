import { useRef, useState, type ReactNode } from 'react'
import { Archive } from 'lucide-react'

interface SwipeToArchiveProps {
  onArchive: () => void
  children: ReactNode
  disabled?: boolean
}

const THRESHOLD = 72  // px swipe distance to trigger archive

// Detect whether the primary input is a pointer that can hover (mouse/trackpad).
// On touch-only devices this returns false.
const isFinePointer = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

export function SwipeToArchive({ onArchive, children, disabled }: SwipeToArchiveProps) {
  const [offset, setOffset] = useState(0)
  const [committed, setCommitted] = useState(false)
  const [hovered, setHovered] = useState(false)
  const startX = useRef<number | null>(null)

  function onTouchStart(e: React.TouchEvent) {
    if (disabled) return
    startX.current = e.touches[0].clientX
    setCommitted(false)
  }

  function onTouchMove(e: React.TouchEvent) {
    if (startX.current === null) return
    // Support both left-swipe (positive dx) and right-swipe (negative dx)
    const dx = e.touches[0].clientX - startX.current   // positive = right, negative = left
    const abs = Math.min(Math.abs(dx), THRESHOLD + 16)
    setOffset(dx < 0 ? -abs : abs)                      // negative = sliding left
  }

  function onTouchEnd() {
    if (Math.abs(offset) >= THRESHOLD) {
      setCommitted(true)
      setOffset(offset < 0 ? -THRESHOLD : THRESHOLD)
      setTimeout(() => {
        onArchive()
        setOffset(0)
        setCommitted(false)
      }, 280)
    } else {
      setOffset(0)
    }
    startX.current = null
  }

  const pct = Math.min(Math.abs(offset) / THRESHOLD, 1)
  // Reveal on whichever side the user is swiping toward
  const revealRight = offset > 0
  const revealLeft = offset < 0

  return (
    <div
      className="relative overflow-hidden rounded-xl"
      onMouseEnter={() => isFinePointer && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Archive reveal — left side (swipe right) */}
      {(revealRight || (!isFinePointer && offset === 0)) && (
        <div
          className="absolute inset-y-0 left-0 flex items-center justify-start px-4 rounded-xl pointer-events-none"
          style={{ backgroundColor: `rgba(251,146,60,${0.15 + pct * 0.55})`, width: `${Math.abs(offset) + 8}px` }}
        >
          <Archive size={18} className="text-orange-400" style={{ opacity: pct }} />
        </div>
      )}

      {/* Archive reveal — right side (swipe left) */}
      {revealLeft && (
        <div
          className="absolute inset-y-0 right-0 flex items-center justify-end px-4 rounded-xl pointer-events-none"
          style={{ backgroundColor: `rgba(251,146,60,${0.15 + pct * 0.55})`, width: `${Math.abs(offset) + 8}px` }}
        >
          <Archive size={18} className="text-orange-400" style={{ opacity: pct }} />
        </div>
      )}

      {/* Swipeable content */}
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: `translateX(${offset}px)`,
          transition: committed || offset === 0 ? 'transform 0.25s ease' : 'none',
        }}
      >
        {children}
      </div>

      {/* Desktop fallback: archive button appears on row hover */}
      {isFinePointer && hovered && !disabled && (
        <button
          onClick={e => { e.stopPropagation(); onArchive() }}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-orange-400 hover:text-orange-300 transition-colors"
          title="Archive"
        >
          <Archive size={16} />
        </button>
      )}
    </div>
  )
}
