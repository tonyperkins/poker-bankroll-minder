import { useState } from 'react'
import { Download, Upload, AlertCircle, CheckCircle2, Trash2 } from 'lucide-react'
import { importSessionsCSV, exportSessionsCSV, exportSessionsJSON } from '@/lib/csvUtility'
import { useAuth } from '@/lib/auth'
import { db } from '@/lib/db'
import { supabase } from '@/lib/supabase'

export function BackupTab() {
  const { user } = useAuth()
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportingJson, setExportingJson] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Clear data safeguard state
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [typedConfirm, setTypedConfirm] = useState('')
  const [clearing, setClearing] = useState(false)

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !user) return

    setImporting(true)
    setError(null)
    setSuccess(null)

    const reader = new FileReader()
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string
        const result = await importSessionsCSV(text, user.id)
        if (result.imported > 0) {
          setSuccess(`Successfully imported ${result.imported} sessions!`)
        }
        if (result.errors.length > 0) {
          setError(`Import completed with errors:\n${result.errors.slice(0, 5).join('\n')}${result.errors.length > 5 ? `\n...and ${result.errors.length - 5} more errors` : ''}`)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to read/parse CSV file.')
      } finally {
        setImporting(false)
        // Reset file input
        e.target.value = ''
      }
    }
    reader.readAsText(file)
  }

  async function handleExport() {
    setExporting(true)
    setError(null)
    setSuccess(null)
    try {
      const csvText = await exportSessionsCSV()
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      link.setAttribute('href', url)
      link.setAttribute('download', `pbm-sessions-${timestamp}.csv`)
      link.style.visibility = 'hidden'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setSuccess('Sessions exported as CSV!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV.')
    } finally {
      setExporting(false)
    }
  }

  async function handleExportJSON() {
    setExportingJson(true)
    setError(null)
    setSuccess(null)
    try {
      const jsonText = await exportSessionsJSON()
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      link.setAttribute('href', url)
      link.setAttribute('download', `pbm-sessions-${timestamp}.json`)
      link.style.visibility = 'hidden'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setSuccess('Full backup exported as JSON!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export JSON.')
    } finally {
      setExportingJson(false)
    }
  }

  async function handleClearAllData() {
    if (typedConfirm !== 'DELETE ALL' || !user) return
    setClearing(true)
    setError(null)
    setSuccess(null)

    try {
      // 1. Clear local IndexedDB tables
      await db.sessions.clear()
      await db.venues.clear()
      await db.gameConfigs.clear()
      await db.venueGroups.clear()
      await db.financialTransactions.clear()

      // 2. Hard-delete remote records for this user (dev/admin wipe only — this
      // is the one place we bypass soft deletes). Children cascade via FKs.
      await supabase.from('financial_transaction').delete().eq('user_id', user.id)

      const { error: err1 } = await supabase.from('session').delete().eq('user_id', user.id)
      const { error: err2 } = await supabase.from('venue').delete().eq('user_id', user.id)
      const { error: err3 } = await supabase.from('game_config').delete().eq('user_id', user.id)
      await supabase.from('venue_group').delete().eq('user_id', user.id)

      if (err1 || err2 || err3) {
        throw new Error('Local database cleared, but failed to wipe remote server backup completely.')
      }

      setSuccess('All local and cloud session data has been securely deleted.')
      setShowClearConfirm(false)
      setTypedConfirm('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear all data.')
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-md">
      <div>
        <h3 className="text-sm font-semibold text-white uppercase tracking-wider mb-1">
          Import / Export Data
        </h3>
        <p className="text-xs text-[#A1A1AA]">
          Export your sessions as a native CSV or full JSON backup. Import accepts the legacy Poker Minder CSV format to migrate historical data.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        {/* Export buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#27272A] p-4 text-sm font-bold text-white border border-white/5 transition-colors hover:bg-[#3F3F46] active:scale-98"
          >
            <Download size={18} className="text-[#00A3FF]" />
            <span className="whitespace-nowrap">{exporting ? 'Exporting…' : 'Export CSV'}</span>
          </button>
          <button
            onClick={handleExportJSON}
            disabled={exportingJson}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#27272A] p-4 text-sm font-bold text-white border border-white/5 transition-colors hover:bg-[#3F3F46] active:scale-98"
          >
            <Download size={18} className="text-[#4ADE80]" />
            <span className="whitespace-nowrap">{exportingJson ? 'Exporting…' : 'Export JSON'}</span>
          </button>
        </div>

        {/* Import Input */}
        <label className="flex items-center justify-center gap-2 rounded-xl bg-[#27272A] p-4 text-sm font-bold text-white border border-white/5 cursor-pointer transition-colors hover:bg-[#3F3F46] active:scale-98">
          <Upload size={18} className="text-[#4ADE80] shrink-0" />
          <span className="whitespace-nowrap">{importing ? 'Importing sessions...' : 'Import from CSV'}</span>
          <input
            type="file"
            accept=".csv"
            onChange={handleImport}
            disabled={importing}
            className="hidden"
          />
        </label>
      </div>

      <div className="h-px bg-white/5 my-2" />

      {/* Danger Zone: Clear Data */}
      <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-5 flex flex-col gap-4">
        <div>
          <h4 className="text-sm font-bold text-red-400">Danger Zone</h4>
          <p className="text-xs text-[#A1A1AA] mt-1">
            Permanently delete all sessions, custom venues, and game stakes from both this device and your cloud backup. This cannot be undone.
          </p>
        </div>

        {showClearConfirm ? (
          <div className="flex flex-col gap-3 animate-in fade-in duration-200">
            <p className="text-xs text-red-300 font-semibold">
              Type <span className="underline font-extrabold text-white">DELETE ALL</span> below to confirm permanent wipe:
            </p>
            <input
              type="text"
              placeholder="DELETE ALL"
              value={typedConfirm}
              onChange={e => setTypedConfirm(e.target.value)}
              className="input text-white border-red-500/20 focus:border-red-500/50"
            />
            <div className="flex gap-2">
              <button
                onClick={handleClearAllData}
                disabled={typedConfirm !== 'DELETE ALL' || clearing}
                className="flex-1 btn-primary bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 text-xs rounded-xl disabled:opacity-40"
              >
                {clearing ? 'Clearing...' : 'Wipe Everything'}
              </button>
              <button
                onClick={() => {
                  setShowClearConfirm(false)
                  setTypedConfirm('')
                }}
                disabled={clearing}
                className="btn-secondary py-2.5 px-4 text-xs font-bold rounded-xl"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowClearConfirm(true)}
            className="flex items-center justify-center gap-2 rounded-xl bg-red-500/10 hover:bg-red-500/25 border border-red-500/20 p-4 text-sm font-bold text-red-400 transition-colors"
          >
            <Trash2 size={18} />
            Wipe All Session Data
          </button>
        )}
      </div>

      {/* Success/Error Alerts */}
      {success && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[#4ADE80]/10 border border-[#4ADE80]/20 p-4 text-sm text-[#4ADE80]">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <p className="whitespace-pre-wrap">{success}</p>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[#F87171]/10 border border-[#F87171]/20 p-4 text-sm text-[#F87171]">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <p className="whitespace-pre-wrap">{error}</p>
        </div>
      )}
    </div>
  )
}
