import { db } from './db'
import { scheduleSync } from './sync'
import { toCents, toDollars } from './money'
import { generateUUID, generateDeterministicUUID } from './uuid'
import type { SessionExpense } from '@/types'
import type {
  LocalVenue,
  LocalGameConfig,
  LocalCashSession,
  LocalTournamentSession,
} from './db'

function now() { return new Date().toISOString() }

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

export async function exportSessionsCSV(): Promise<string> {
  const allSessions = await db.sessions.toArray()
  const sessions = allSessions.filter(
    (s): s is LocalCashSession => s.kind === 'cash' && !s.deletedAt
  )
  const venues = await db.venues.toArray()
  const configs = await db.gameConfigs.toArray()

  const venueMap = new Map(venues.map((v: LocalVenue) => [v.id, v.name]))
  const configMap = new Map(configs.map((c: LocalGameConfig) => [c.id, c]))

  const headers = [
    'Game',
    'Currency',
    'Buyin',
    'Cashed Out',
    'Profit',
    'Start Date',
    'End Date',
    'Time Paused',
    'Time Played in hours',
    'Location',
    'Cashgame/Tournament',
    'Blinds',
    'Participants',
    'Endposition',
    'Online',
    'Notes',
    'Expenses'
  ]

  const csvRows = [headers.join(',')]

  for (const s of sessions) {
    const config = configMap.get(s.gameConfigId)
    const venueName = venueMap.get(s.venueId) || ''

    // Stored amounts are integer cents; export in dollars.
    const buyInTotal = toDollars(s.buyIns.reduce((sum: number, b) => sum + b.amount, 0))
    const cashedOut = toDollars(s.cashOut ?? 0)
    const profit = cashedOut - buyInTotal
    const expenseTotal = toDollars(s.expenses.reduce((sum: number, e) => sum + e.amount, 0))

    const started = new Date(s.startedAt)
    const ended = s.endedAt ? new Date(s.endedAt) : new Date()
    const diffHours = Math.abs(ended.getTime() - started.getTime()) / 36e5

    const gameFamily = config ? config.gameFamily : 'holdem'
    const bettingStructure = config ? config.bettingStructure : 'no_limit'
    const stakes = config ? config.stakes : [1, 2]

    const gameName = `${gameFamily === 'holdem' ? 'Texas Holdem' : 'Omaha'} - ${bettingStructure === 'pot_limit' ? 'PL' : 'NL'}`
    const blinds = `$${stakes[0]}/$${stakes[1]}`

    const formatDate = (d: Date) => {
      const pad = (n: number) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    }

    const row = [
      `"${gameName}"`,
      'USD',
      buyInTotal.toFixed(2),
      cashedOut.toFixed(2),
      profit.toFixed(2),
      `"${formatDate(started)}"`,
      s.endedAt ? `"${formatDate(ended)}"` : '""',
      '', // Time Paused
      diffHours.toFixed(2),
      `"${venueName}"`,
      'Cashgame',
      `"${blinds}"`,
      '0',
      '0',
      'No',
      `"${(s.notes || '').replace(/"/g, '""')}"`,
      expenseTotal.toFixed(2)
    ]

    csvRows.push(row.join(','))
  }

  return csvRows.join('\n')
}
