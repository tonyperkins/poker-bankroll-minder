import { useEffect, useRef, useState } from 'react'
import { Download, FileUp, ShieldCheck, Upload } from 'lucide-react'
import { importSessionsCSV, exportSessionsCSV, exportSessionsJSON } from '@/lib/csvUtility'
import { useAuth } from '@/lib/auth'
import { createBackup, previewRestore, type RestorePreview } from '@/lib/backup'
import { formatCurrency } from '@/lib/utils'

const labels = {
  sessions: 'Sessions', venues: 'Venues', venueGroups: 'Venue groups',
  gameConfigs: 'Games', financialTransactions: 'Club fees',
}
const baseButton = 'flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-[15px] font-semibold disabled:opacity-50'
const button = baseButton + ' bg-white/5 hover:bg-white/10'
const primary = baseButton + ' bg-[#005FB8] hover:bg-[#0072D7]'

function download(contents: string, name: string, format: 'json' | 'csv') {
  const type = format === 'csv' ? 'text/csv' : 'application/json'
  const url = URL.createObjectURL(new Blob([contents], { type: type + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `pbm-${name}-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.${format}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

function Review({ preview, account, onCancel, onConfirm, busy }: {
  preview: RestorePreview
  account: string
  onCancel: () => void
  onConfirm: (allowDeletions: boolean) => void
  busy: boolean
}) {
  const [confirmed, setConfirmed] = useState(false)
  const { kept } = preview
  return (
    <section aria-label="Restore preview" className="space-y-3">
      <div>
        <h3 className="text-[18px] font-bold">Restore preview</h3>
        <p className="text-[#BAC0CB] break-words">{preview.source} · {new Date(preview.exportedAt).toLocaleString()}</p>
        <p className="break-all">Account matched · {account}</p>
      </div>
      <table className="w-full text-right tabular-nums text-[13px]">
        <thead className="text-[#BAC0CB]">
          <tr><th className="text-left">Records</th><th>File</th><th>Add</th><th>Update</th><th>Keep</th></tr>
        </thead>
        <tbody>
          {preview.counts.map(row => (
            <tr key={row.name} className="border-t border-white/10">
              <th scope="row" className="py-1.5 pr-1 text-left font-medium">{labels[row.name]}</th>
              <td>{row.add + row.update + row.keep}</td>
              <td>{row.add}</td><td>{row.update}</td><td>{row.keep}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rounded-lg bg-white/5 p-2 space-y-1 tabular-nums">
        <p className="flex justify-between gap-2 flex-wrap">File session P/L <strong>{formatCurrency(preview.totals.profit)}</strong></p>
        <p className="flex justify-between gap-2 flex-wrap">File club fees <strong>{formatCurrency(preview.totals.fees)}</strong></p>
        <p className="text-[13px] text-[#BAC0CB]">Totals exclude live play and deleted records. Fees are separate from P/L.</p>
      </div>
      <p>{preview.pending} pending at backup</p>
      {preview.counts.some(row => row.keep > 0) && (
        <p className="text-[#BAC0CB]">Keeping local records · {kept.pending} pending · {kept.deleted} deleted · {kept.newer} newer · {kept.equal} same timestamp</p>
      )}
      <p className="text-[#BAC0CB]">Only newer file versions can update synced records. Pending edits, local deletions and records missing from the file stay untouched. Restored changes will sync when online.</p>
      {preview.deletions > 0 && (
        <label className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2 text-amber-200">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}
            className="mt-0.5 size-4 shrink-0" disabled={busy} />
          Apply {preview.deletions} deletion {preview.deletions === 1 ? 'record' : 'records'}. This can hide older records on other devices after sync.
        </label>
      )}
      {preview.changes > 0 ? (
        <button className={primary} disabled={busy || (preview.deletions > 0 && !confirmed)} onClick={() => onConfirm(confirmed)}>
          {busy ? 'Restoring…' : `Restore ${preview.changes} ${preview.changes === 1 ? 'record' : 'records'}`}
        </button>
      ) : <p role="status">Nothing to restore. All records were kept.</p>}
      <button className={button} onClick={onCancel} disabled={busy}>{preview.changes ? 'Cancel' : 'Close preview'}</button>
    </section>
  )
}

export function BackupTab() {
  const { user } = useAuth()
  return user ? <LedgerFiles key={user.id} userId={user.id} account={user.email ?? user.id} /> : null
}

function LedgerFiles({ userId, account }: { userId: string; account: string }) {
  const [preview, setPreview] = useState<RestorePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const backupInput = useRef<HTMLInputElement>(null)
  const csvInput = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (preview || message || error) panel.current?.scrollIntoView({ block: 'start' })
  }, [preview, message, error])

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await task()
    } catch (failure) {
      setPreview(null)
      setError(failure instanceof Error ? failure.message : 'Could not process this file.')
    } finally {
      setBusy(false)
    }
  }

  function saveBackup() {
    return run(async () => {
      const { json, warning } = await createBackup(userId)
      download(json, 'ledger', 'json')
      if (warning) setError(warning)
      else setMessage('Backup prepared. Save the downloaded file somewhere private.')
    })
  }

  function readFile(input: HTMLInputElement, kind: 'backup' | 'csv') {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    return run(async () => {
      if (kind === 'backup') {
        setPreview(await previewRestore(await file.text(), userId))
      } else {
        const result = await importSessionsCSV(await file.text(), userId)
        setMessage(`Imported ${result.imported} sessions.`)
        if (result.errors.length) setError(result.errors.slice(0, 5).join('\n'))
      }
    })
  }

  function restore(allowDeletions: boolean) {
    if (!preview) return
    return run(async () => {
      await preview.apply(userId, allowDeletions)
      setMessage(`Restored ${preview.changes} locally. Check sync in More → Account before switching devices.`)
      setPreview(null)
    })
  }

  function exportSessions(format: 'csv' | 'json') {
    return run(async () => {
      const contents = await (format === 'csv' ? exportSessionsCSV(userId) : exportSessionsJSON(userId))
      download(contents, 'sessions', format)
      setMessage('Session export prepared.')
    })
  }

  return (
    <div ref={panel} className="mx-auto max-w-md space-y-4 text-[15px] leading-relaxed text-white">
      {message && <p role="status" className="rounded-lg bg-emerald-400/10 p-3 text-emerald-300">{message}</p>}
      {error && <p role="alert" className="whitespace-pre-wrap break-words rounded-lg bg-red-400/10 p-3 text-red-300">{error}</p>}
      {preview ? <Review preview={preview} account={account} onCancel={() => setPreview(null)} onConfirm={restore} busy={busy} /> : (
        <>
          <section className="space-y-2 rounded-2xl border border-white/10 bg-[#13131A] p-3">
            <h3 className="flex items-center gap-2 text-[18px] font-bold"><ShieldCheck size={20} className="text-emerald-400" /> Ledger backup</h3>
            <p className="text-[#BAC0CB]">All sessions, fees, venues, groups and games on this device, including unsynced changes. Keep the unencrypted file private.</p>
            <button className={primary} disabled={busy} onClick={saveBackup}><Download size={18} /> Download backup</button>
            <button className={button} disabled={busy} onClick={() => backupInput.current?.click()}><FileUp size={18} /> Preview restore</button>
            <input ref={backupInput} type="file" accept=".json,application/json" hidden aria-label="Ledger backup file"
              onChange={event => readFile(event.currentTarget, 'backup')} />
            <p className="text-[13px] text-[#BAC0CB]">Choose a backup or daily snapshot for this account. Review changes before saving.</p>
          </section>
          <section className="space-y-2">
            <h3 className="text-[18px] font-bold">Session exports</h3>
            <p className="text-[#BAC0CB]">For analysis only. CSV and JSON exports exclude club fees and venue groups and cannot restore your ledger.</p>
            <div className="flex flex-wrap gap-2">
              {(['csv', 'json'] as const).map(format => (
                <button key={format} className={button + ' flex-1'} disabled={busy} onClick={() => exportSessions(format)}>
                  <Download size={16} /> Export {format.toUpperCase()}
                </button>
              ))}
            </div>
          </section>
          <section className="space-y-2 border-t border-white/10 pt-3">
            <h3 className="text-[18px] font-bold">Legacy import</h3>
            <p className="text-[#BAC0CB]">Only original Poker Minder CSV files. Selecting a file starts the import immediately.</p>
            <button className={button} disabled={busy} onClick={() => csvInput.current?.click()}><Upload size={18} /> Import from CSV</button>
            <input ref={csvInput} type="file" accept=".csv" hidden aria-label="Legacy CSV file"
              onChange={event => readFile(event.currentTarget, 'csv')} />
          </section>
        </>
      )}
    </div>
  )
}
