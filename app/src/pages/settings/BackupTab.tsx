import { useState } from 'react'
import { Download, Upload, AlertCircle, CheckCircle2 } from 'lucide-react'
import { importSessionsCSV, exportSessionsCSV, exportSessionsJSON } from '@/lib/csvUtility'
import { useAuth } from '@/lib/auth'

export function BackupTab() {
  const { user } = useAuth()
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportingJson, setExportingJson] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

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
    if (!user) return
    setExporting(true)
    setError(null)
    setSuccess(null)
    try {
      const csvText = await exportSessionsCSV(user.id)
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
    if (!user) return
    setExportingJson(true)
    setError(null)
    setSuccess(null)
    try {
      const jsonText = await exportSessionsJSON(user.id)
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
      setSuccess('Sessions exported as JSON!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export JSON.')
    } finally {
      setExportingJson(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-md">
      <div>
        <h3 className="text-sm font-semibold text-white uppercase tracking-wider mb-1">
          Import / Export Data
        </h3>
        <p className="text-xs text-[#A1A1AA]">
          CSV and JSON export your sessions. Club fees and venue groups are excluded.
          Only legacy Poker Minder CSV files can be imported. Neither export can restore the ledger.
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
