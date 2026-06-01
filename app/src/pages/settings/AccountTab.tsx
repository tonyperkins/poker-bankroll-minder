import { useAuth } from '@/lib/auth'

export function AccountTab() {
  const { user, signOut } = useAuth()

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4">
        <p className="text-xs text-[var(--color-text-muted)] mb-1">Signed in as</p>
        <p className="text-sm font-medium text-[var(--color-text-primary)]">{user?.email}</p>
      </div>
      <button onClick={signOut} className="btn-secondary w-full">
        Sign out
      </button>
    </div>
  )
}
