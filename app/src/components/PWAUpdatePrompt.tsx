import { useRegisterSW } from 'virtual:pwa-register/react'

// A minimal, non-blocking toast. When a new service worker is waiting, we offer
// a reload rather than auto-updating — a silent reload could interrupt live
// session entry. "Offline ready" confirms the app shell is cached.
export function PWAUpdatePrompt() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  const close = () => {
    setOfflineReady(false)
    setNeedRefresh(false)
  }

  if (!offlineReady && !needRefresh) return null

  return (
    <div className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 px-4 w-full max-w-sm">
      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#13131A] p-3 shadow-2xl">
        <p className="flex-1 text-xs font-semibold text-white">
          {needRefresh ? 'A new version is available.' : 'Ready to work offline.'}
        </p>
        {needRefresh && (
          <button
            onClick={() => updateServiceWorker(true)}
            className="rounded-lg bg-[#00A3FF] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#008CE0]"
          >
            Reload
          </button>
        )}
        <button
          onClick={close}
          className="rounded-lg bg-white/5 px-3 py-1.5 text-xs font-bold text-[#A1A1AA] hover:text-white"
        >
          Dismiss
        </button>
      </div>
    </div>
  )
}
