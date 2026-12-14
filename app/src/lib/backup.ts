import { sessionProfit } from '@/types'
import { db } from './db'
import { decodeBackup, encodeBackup, storeNames, type Ledger } from './backupFormat'
import { scheduleSync } from './sync'

const stores = storeNames.map(name => db[name])
type LedgerRow = Ledger[keyof Ledger][number]

async function readLedger(userId: string): Promise<Ledger> {
  if (!userId) throw new Error('Sign in before accessing your ledger.')
  return {
    venueGroups: await db.venueGroups.where('userId').equals(userId).toArray(),
    venues: await db.venues.where('userId').equals(userId).toArray(),
    gameConfigs: await db.gameConfigs.where('userId').equals(userId).toArray(),
    financialTransactions: await db.financialTransactions.where('userId').equals(userId).toArray(),
    sessions: await db.sessions.where('userId').equals(userId).toArray(),
  }
}

export async function createBackup(userId: string) {
  const ledger = await db.transaction('r', stores, () => readLedger(userId))
  return encodeBackup(ledger, userId)
}

function fileTotals(ledger: Ledger) {
  const finished = ledger.sessions.filter(row => !row.deletedAt && row.endedAt)
  const fees = ledger.financialTransactions.filter(row => !row.deletedAt)
  return {
    profit: finished.reduce((sum, row) => sum + (sessionProfit(row) ?? 0), 0),
    fees: fees.reduce((sum, row) => sum + row.amount, 0),
  }
}

export async function previewRestore(json: string, userId: string) {
  const { source, exportedAt, tables } = await decodeBackup(json, userId)
  const current = await db.transaction('r', stores, async () => {
    for (const name of storeNames) {
      const ids = tables[name].map(row => row.id)
      if (await db[name].where('id').anyOf(ids).and(row => row.userId !== userId).first()) {
        throw new Error('A record ID belongs to another account on this device.')
      }
    }
    return readLedger(userId)
  })

  const live = new Set(current.sessions.filter(row => !row.endedAt && !row.deletedAt).map(row => row.id))
  let pending = 0
  let deletions = 0
  const kept = { pending: 0, deleted: 0, newer: 0, equal: 0 }
  let changes = 0
  const plans = storeNames.map(name => {
    const local = new Map<string, LedgerRow>(current[name].map(row => [row.id, row]))
    const add: LedgerRow[] = []
    const update: LedgerRow[] = []
    for (const row of tables[name]) {
      if (row._dirty) pending++
      const existing = local.get(row.id)
      if (existing) {
        const localTime = Date.parse(existing.updatedAt)
        const fileTime = Date.parse(row.updatedAt)
        if (!Number.isFinite(localTime)) throw new Error('Invalid local timestamp. Keep a device backup for manual recovery.')
        if (existing.deletedAt || existing._dirty || localTime >= fileTime) {
          if (existing.deletedAt) kept.deleted++
          else if (existing._dirty) kept.pending++
          else if (localTime > fileTime) kept.newer++
          else kept.equal++
          continue
        }
      }

      // Preserve original versions so a newer server edit still wins on sync.
      const restored = { ...row, _dirty: true }
      if (existing) update.push(restored)
      else add.push(restored)
      if (row.deletedAt) deletions++
      if ('kind' in row) {
        if (row.endedAt || row.deletedAt) live.delete(row.id)
        else live.add(row.id)
      }
    }
    changes += add.length + update.length
    return { name, add, update, keep: tables[name].length - add.length - update.length }
  })
  if (live.size > 1) throw new Error('This restore would leave two live sessions. Close the current session and preview again.')

  // Indexed reads are ordered by user ID and primary key. Compare the whole
  // account inside the write transaction, including pending flags and edits
  // from a second tab, before committing the exact changes shown.
  const before = JSON.stringify(current)
  async function apply(activeUserId: string, allowDeletions = false) {
    if (userId !== activeUserId) throw new Error('Account changed. Select the file again.')
    if (deletions && !allowDeletions) throw new Error('Review and confirm the deletion records first.')
    if (!changes) return
    await db.transaction('rw', stores, async () => {
      if (JSON.stringify(await readLedger(userId)) !== before) {
        throw new Error('The ledger changed after preview. Select the file again to review the latest changes.')
      }
      for (const { name, add, update } of plans) {
        const store = db.table<LedgerRow, string>(name)
        // bulkAdd also rejects collisions created by another account since preview.
        if (add.length) await store.bulkAdd(add)
        if (update.length) await store.bulkPut(update)
      }
    }).catch(error => {
      if (error.name === 'BulkError' || error.name === 'ConstraintError') {
        throw new Error('Nothing was restored. A record could not be saved. Check the account and device storage before trying again.')
      }
      if (error.name === 'QuotaExceededError') {
        throw new Error('Nothing was restored. Free up space without clearing this site’s data, then try again.')
      }
      throw error
    })
    scheduleSync()
  }

  return {
    source, exportedAt, pending, deletions, changes, kept, apply,
    totals: fileTotals(tables),
    counts: plans.map(({ name, add, update, keep }) => ({ name, add: add.length, update: update.length, keep })),
  }
}

export type RestorePreview = Awaited<ReturnType<typeof previewRestore>>
