import { useRef, useState, type ReactNode } from 'react'
import { Archive } from 'lucide-react'

interface SwipeToArchiveProps {
  onArchive: () => void
  children: ReactNode
  disabled?: boolean
}

const THRESHOLD = 72  // px to trigger

export function SwipeToArchive({ onArchive, children, disabled }: SwipeToArchiveProps) {
  const [offset, setOffset] = useState(0)
  const [committed, setCommitted] = useState(false)
  const startX = useRef<number | null>(null)
  const el = useRef<HTMLDivElement>(null)

  function onTouchStart(e: React.TouchEvent) {
    if (disabled) return
    startX.current = e.touches[0].clientX
    setCommitted(false)
  }

  function onTouchMove(e: React.TouchEvent) {
    if (startX.current === null) return
    const dx = startX.current - e.touches[0].clientX
    if (dx < 0) { setOffset(0); return }
    setOffset(Math.min(dx, THRESHOLD + 16))
  }

  function onTouchEnd() {
    if (offset >= THRESHOLD) {
      setCommitted(true)
      setOffset(THRESHOLD)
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

  const pct = Math.min(offset / THRESHOLD, 1)

  return (
    <div className="relative overflow-hidden rounded-xl">
      {/* Archive reveal layer */}
      <div
        className="absolute inset-y-0 right-0 flex items-center justify-end px-4 rounded-xl"
        style={{ backgroundColor: `rgba(251,146,60,${0.15 + pct * 0.55})`, width: `${offset + 8}px` }}
      >
        <Archive size={18} className="text-orange-400" style={{ opacity: pct }} />
      </div>

      {/* Swipeable content */}
      <div
        ref={el}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: `translateX(-${offset}px)`,
          transition: committed || offset === 0 ? 'transform 0.25s ease' : 'none',
        }}
      >
        {children}
      </div>
    </div>
  )
}
