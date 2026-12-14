import { db } from './db'
import { scheduleSync } from './sync'
import { toCents } from './money'
import { generateDeterministicUUID } from './uuid'
import type { SessionExpense } from '@/types'
import type {
  LocalVenue,
  LocalGameConfig,
  LocalCashSession,
  LocalTournamentSession,
} from './db'

function now() { return new Date().toISOString() }

// Inline deriveGameLabel to avoid circular import
function deriveLabel(config: LocalGameConfig): string {
  const stakeLabel = config.stakes.join('/')
  const familyMap: Record<string, string> = { holdem:'NLH', omaha:'PLO', stud:'Stud', draw:'Draw', mixed:'Mixed' }
  const prefixMap: Record<string, string> = { pot_limit:'PL', fixed_limit:'FL', spread_limit:'SL' }
  const prefix = prefixMap[config.bettingStructure] ?? ''
  const suffix = familyMap[config.gameFamily] ?? config.gameFamily
  const label  = prefix ? `${prefix} ${suffix}` : suffix
  return config.name ?? `${stakeLabel} ${label}`
}

// Map CSV Game formats to gameFamily / bettingStructure
function parseGameConfig(gameStr: string, blindsStr: string): { gameFamily: 'holdem' | 'omaha' | 'stud' | 'draw' | 'mixed'; bettingStructure: 'pot_limit' | 'fixed_limit' | 'no_limit' | 'spread_limit'; stakes: [number, number] } {
  const normGame = gameStr.toLowerCase()
  let gameFamily: 'holdem' | 'omaha' | 'stud' | 'draw' | 'mixed' = 'holdem'
  let bettingStructure: 'pot_limit' | 'fixed_limit' | 'no_limit' | 'spread_limit' = 'no_limit'

  if (normGame.includes('omaha')) {
    gameFamily = 'omaha'
    bettingStructure = 'pot_limit'
  } else if (normGame.includes('stud')) {
    gameFamily = 'stud'
    bettingStructure = 'fixed_limit'
  } else if (normGame.includes('mixed')) {
    gameFamily = 'mixed'
  } else if (normGame.includes('limit')) {
    bettingStructure = 'fixed_limit'
  }

  // Parse stakes (blinds like "$1/$3" or "1/2")
  let stakes: [number, number] = [1, 2]
  if (blindsStr) {
    const cleanBlinds = blindsStr.replace(/\$/g, '')
    const parts = cleanBlinds.split('/')
    if (parts.length >= 2) {
      const sb = parseFloat(parts[0])
      const bb = parseFloat(parts[1])
      if (!isNaN(sb) && !isNaN(bb)) {
        stakes = [sb, bb]
      }
    }
  }

  return { gameFamily, bettingStructure, stakes }
}

export async function importSessionsCSV(csvText: string, userId: string): Promise<{ imported: number; errors: string[] }> {
  const lines = csvText.split(/\r?\n/)
  if (lines.length <= 1) return { imported: 0, errors: ['CSV file is empty'] }

  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''))

  // Find column indices
  const getIndex = (name: string) => headers.findIndex(h => h.toLowerCase() === name.toLowerCase())
  const idxGame = getIndex('Game')
  const idxBuyin = getIndex('Buyin')
  const idxCashedOut = getIndex('Cashed Out')
  const idxStartDate = getIndex('Start Date')
  const idxEndDate = getIndex('End Date')
  const idxLocation = getIndex('Location')
  const idxType = getIndex('Cashgame/Tournament')
  const idxBlinds = getIndex('Blinds')
  const idxNotes = getIndex('Notes')
  const idxExpenses = getIndex('Expenses')

  if (idxStartDate === -1 || idxLocation === -1 || idxBuyin === -1) {
    return { imported: 0, errors: ['Missing core required headers (Start Date, Location, Buyin)'] }
  }

  let importedCount = 0
  const errors: string[] = []

  // Pre-load venues and game configs to avoid duplicate inserts.
  const existingVenues = await db.venues.toArray()
  const existingConfigs = await db.gameConfigs.toArray()

  const venueCache = new Map<string, string>(existingVenues.map((v: LocalVenue) => [v.name.toLowerCase(), v.id]))
  const configCache = new Map<string, string>()

  const configKey = (family: string, structure: string, sb: number, bb: number) => `${family}-${structure}-${sb}-${bb}`
  existingConfigs.forEach((c: LocalGameConfig) => {
    configCache.set(configKey(c.gameFamily, c.bettingStructure, c.stakes[0], c.stakes[1]), c.id)
  })

  // Regex that correctly handles quoted strings containing commas.
  const csvLineRegex = /,(?=(?:(?:[^"]*"){2})*[^"]*$)/

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue

    const cols = line.split(csvLineRegex).map(c => c.trim().replace(/^"|"$/g, ''))
    if (cols.length < headers.length) {
      continue // Skip malformed rows
    }

    try {
      const typeStr = cols[idxType]?.toLowerCase() || 'cashgame'
      const isTournament = typeStr.includes('tourn')

      const rawLocation = cols[idxLocation]
      if (!rawLocation) continue

      // Resolve Venue ID (get or create). New rows are written Dexie-only and
      // marked dirty; the sync engine pushes them.
      let resolvedVenueId = venueCache.get(rawLocation.toLowerCase())
      if (!resolvedVenueId) {
        const venueId = generateDeterministicUUID('venue', `${userId}:${rawLocation.toLowerCase().trim()}`)
        const newVenue: LocalVenue = {
          id: venueId,
          userId,
          name: rawLocation,
          currency: 'USD',
          isArchived: false,
          createdAt: now(),
          updatedAt: now(),
          _dirty: true,
        }
        await db.venues.put(newVenue)
        resolvedVenueId = newVenue.id
        venueCache.set(rawLocation.toLowerCase(), resolvedVenueId)
      }

      // Resolve Game Config ID
      const { gameFamily, bettingStructure, stakes } = parseGameConfig(cols[idxGame] || '', cols[idxBlinds] || '')
      const key = configKey(gameFamily, bettingStructure, stakes[0], stakes[1])
      let resolvedConfigId = configCache.get(key)

      if (!resolvedConfigId) {
        const configId = generateDeterministicUUID('gameConfig', `${userId}:${gameFamily}:${bettingStructure}:${stakes[0]}:${stakes[1]}`)
        const newConfig: LocalGameConfig = {
          id: configId,
          userId,
          gameFamily,
          bettingStructure,
          stakes,
          isArchived: false,
          createdAt: now(),
          updatedAt: now(),
          _dirty: true,
        }
        await db.gameConfigs.put(newConfig)
        resolvedConfigId = newConfig.id
        configCache.set(key, resolvedConfigId)
      }

      // Parse dates and financial fields
      const startedAt = new Date(cols[idxStartDate]).toISOString()
      const endedAt = cols[idxEndDate] ? new Date(cols[idxEndDate]).toISOString() : new Date().toISOString()

      // CSV amounts are in dollars; store as integer cents.
      const buyInVal = toCents(parseFloat(cols[idxBuyin]) || 0)
      const cashOutVal = toCents(parseFloat(cols[idxCashedOut]) || 0)
      const expenseVal = toCents(parseFloat(cols[idxExpenses]) || 0)
      const notesVal = cols[idxNotes] || ''

      const sessionId = generateDeterministicUUID('session', `${userId}:${startedAt}:${isTournament ? 'tournament' : 'cash'}`)

      // Skip if this session already exists locally (idempotent re-import guard).
      const existing = await db.sessions.get(sessionId)
      if (existing) continue

      const rawExpenses: SessionExpense[] = expenseVal > 0
        ? [{ id: generateDeterministicUUID('expense', `${sessionId}:other`), type: 'other', amount: expenseVal }]
        : []

      if (isTournament) {
        const newTournSession: LocalTournamentSession = {
          id: sessionId,
          userId,
          kind: 'tournament',
          venueId: resolvedVenueId,
          gameConfigId: resolvedConfigId,
          startedAt,
          endedAt,
          entries: [{ id: generateDeterministicUUID('entry', `${sessionId}:initial`), type: 'initial', amount: buyInVal, occurredAt: startedAt }],
          payout: { amount: cashOutVal },
          expenses: rawExpenses,
          notes: notesVal || undefined,
          createdAt: now(),
          updatedAt: now(),
          _dirty: true,
        }
        await db.sessions.put(newTournSession)
      } else {
        const newSession: LocalCashSession = {
          id: sessionId,
          userId,
          kind: 'cash',
          venueId: resolvedVenueId,
          gameConfigId: resolvedConfigId,
          startedAt,
          endedAt,
          buyIns: [{ id: generateDeterministicUUID('buyin', `${sessionId}:initial`), amount: buyInVal, occurredAt: startedAt }],
          expenses: rawExpenses,
          cashOut: cashOutVal,
          notes: notesVal || undefined,
          createdAt: now(),
          updatedAt: now(),
          _dirty: true,
        }
        await db.sessions.put(newSession)
      }

      importedCount++
    } catch (err) {
      errors.push(`Row ${i}: ${err instanceof Error ? err.message : 'Unknown error'}`)
    }
  }

  // Push everything we just imported in the background.
  if (importedCount > 0) scheduleSync()

  return { imported: importedCount, errors }
}

// ─────────────────────────────────────────────────────────────────────────────
// NATIVE EXPORT — aligned to the app data model
//
// exportSessionsCSV  → CSV faithful to the Session discriminated union.
//                      One row per session; JSONB columns for arrays.
//                      Amounts are integer CENTS (avoids float drift).
//
// The legacy importSessionsCSV is intentionally preserved for re-importing
// data from the original third-party tool format.
// ─────────────────────────────────────────────────────────────────────────────

function csvQuote(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '""'
  const s = String(value)
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return `"${s}"`
}

function readExport(userId: string) {
  return db.transaction('r', db.sessions, db.venues, db.gameConfigs, async () => ({
    sessions: await db.sessions.where('userId').equals(userId).filter(row => !row.deletedAt).toArray(),
    venues: await db.venues.where('userId').equals(userId).toArray(),
    configs: await db.gameConfigs.where('userId').equals(userId).toArray(),
  }))
}

export async function exportSessionsCSV(userId: string): Promise<string> {
  const { sessions, venues, configs } = await readExport(userId)

  const venueMap  = new Map(venues.map((v: LocalVenue) => [v.id, v]))
  const configMap = new Map(configs.map((c: LocalGameConfig) => [c.id, c]))

  // ── Headers ──────────────────────────────────────────────────────────────
  const headers = [
    // Identity
    'id',
    'kind',
    // References (IDs + human-readable names)
    'venueId',
    'venueName',
    'gameConfigId',
    'gameLabel',
    'gameFamily',
    'bettingStructure',
    'stakes',
    // Timing (ISO-8601)
    'startedAt',
    'endedAt',
    // Cash-session columns (empty for tournaments)
    'buyIns_json',       // JSON array of {id,amount,occurredAt}
    'cashOut_cents',
    // Tournament columns (empty for cash)
    'tournamentName',
    'entries_json',      // JSON array of {id,type,amount,occurredAt}
    'payout_cents',
    'payoutPlace',
    // Shared
    'expenses_json',     // JSON array of {id,type,amount,notes}
    'notes',
    // Computed helpers (informational only — not imported)
    'totalInvested_cents',
    'profit_cents',
    // Sync metadata
    'createdAt',
    'updatedAt',
  ]

  const rows: string[] = [headers.join(',')]

  for (const s of sessions) {
    const venue  = venueMap.get(s.venueId)
    const config = configMap.get(s.gameConfigId)

    const gameLabel = config ? deriveLabel(config) : ''

    // Cash-specific
    const buyInsJson = s.kind === 'cash'
      ? JSON.stringify(s.buyIns)
      : ''
    const cashOutCents = s.kind === 'cash' ? (s.cashOut ?? '') : ''

    // Tournament-specific
    const entriesJson    = s.kind === 'tournament' ? JSON.stringify(s.entries)                : ''
    const payoutCents    = s.kind === 'tournament' ? (s.payout?.amount ?? '')                : ''
    const payoutPlace    = s.kind === 'tournament' ? (s.payout?.place  ?? '')                : ''
    const tournamentName = s.kind === 'tournament' ? (s.tournamentName ?? '')                : ''

    // Profit (informational)
    const totalInvested =
      s.kind === 'cash'
        ? s.buyIns.reduce((sum: number, b) => sum + b.amount, 0)
        : s.kind === 'tournament'
          ? s.entries.reduce((sum: number, e) => sum + e.amount, 0)
          : 0
    const payout = s.kind === 'cash' ? (s.cashOut ?? null) : (s.payout?.amount ?? null)
    const profitCents = payout !== null ? payout - totalInvested : ''

    const row = [
      csvQuote(s.id),
      csvQuote(s.kind),
      csvQuote(s.venueId),
      csvQuote(venue?.name),
      csvQuote(s.gameConfigId),
      csvQuote(gameLabel),
      csvQuote(config?.gameFamily),
      csvQuote(config?.bettingStructure),
      csvQuote(config?.stakes.join('/')),
      csvQuote(s.startedAt),
      csvQuote(s.endedAt),
      csvQuote(buyInsJson),
      csvQuote(cashOutCents),
      csvQuote(tournamentName),
      csvQuote(entriesJson),
      csvQuote(payoutCents),
      csvQuote(payoutPlace),
      csvQuote(JSON.stringify(s.expenses)),
      csvQuote((s.notes ?? '').replace(/"/g, '""')),
      csvQuote(totalInvested),
      csvQuote(profitCents),
      csvQuote(s.createdAt),
      csvQuote(s.updatedAt),
    ]

    rows.push(row.join(','))
  }

  return rows.join('\n')
}

export async function exportSessionsJSON(userId: string): Promise<string> {
  const { sessions, venues, configs } = await readExport(userId)

  const venueMap  = new Map(venues.map((v: LocalVenue)      => [v.id, v]))
  const configMap = new Map(configs.map((c: LocalGameConfig) => [c.id, c]))

  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    sessions: sessions.map(s => ({
      ...s,
      // Embed full venue + config objects so the file is self-contained
      _venue:  venueMap.get(s.venueId)  ?? null,
      _config: configMap.get(s.gameConfigId) ?? null,
    })),
    venues:  venues.filter((v: LocalVenue)      => !v.deletedAt),
    configs: configs.filter((c: LocalGameConfig) => !c.deletedAt),
  }

  return JSON.stringify(payload, null, 2)
}
