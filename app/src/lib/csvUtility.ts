import { db } from './db'
import { supabase } from './supabase'
import type { SessionExpense } from '@/types'
import type { LocalVenue, LocalGameConfig, LocalCashSession, LocalTournamentSession } from './db'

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

  // Pre-load or cache venues and game configs to speed up insertion and prevent duplication
  const existingVenues = await db.venues.toArray()
  const existingConfigs = await db.gameConfigs.toArray()

  const venueCache = new Map<string, string>(existingVenues.map((v: LocalVenue) => [v.name.toLowerCase(), v.id]))
  const configCache = new Map<string, string>()

  // Helper helper to generate config cache keys
  const configKey = (family: string, structure: string, sb: number, bb: number) => `${family}-${structure}-${sb}-${bb}`
  existingConfigs.forEach((c: LocalGameConfig) => {
    configCache.set(configKey(c.gameFamily, c.bettingStructure, c.stakes[0], c.stakes[1]), c.id)
  })

  // Parse lines using a regex that correctly handles quoted strings with commas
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

      // Resolve Venue ID (get or create)
      let resolvedVenueId = venueCache.get(rawLocation.toLowerCase())
      if (!resolvedVenueId) {
        const newVenue: LocalVenue = {
          id: crypto.randomUUID(),
          userId,
          name: rawLocation,
          currency: 'USD',
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          _syncStatus: 'pending'
        }
        await db.venues.put(newVenue)
        // Sync to Supabase in background
        supabase.from('venues').upsert({
          id: newVenue.id,
          user_id: userId,
          name: newVenue.name,
          currency: 'USD',
          is_archived: false
        }).then()

        resolvedVenueId = newVenue.id
        venueCache.set(rawLocation.toLowerCase(), resolvedVenueId)
      }

      // Resolve Game Config ID
      const { gameFamily, bettingStructure, stakes } = parseGameConfig(cols[idxGame] || '', cols[idxBlinds] || '')
      const key = configKey(gameFamily, bettingStructure, stakes[0], stakes[1])
      let resolvedConfigId = configCache.get(key)
      
      if (!resolvedConfigId) {
        const newConfig: LocalGameConfig = {
          id: crypto.randomUUID(),
          userId,
          gameFamily,
          bettingStructure,
          stakes,
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          _syncStatus: 'pending'
        }
        await db.gameConfigs.put(newConfig)
        // Sync to Supabase in background
        supabase.from('game_configs').upsert({
          id: newConfig.id,
          user_id: userId,
          game_family: newConfig.gameFamily,
          betting_structure: newConfig.bettingStructure,
          stakes: newConfig.stakes,
          is_archived: false
        }).then()

        resolvedConfigId = newConfig.id
        configCache.set(key, resolvedConfigId)
      }

      // Parse dates and financial fields
      const startedAt = new Date(cols[idxStartDate]).toISOString()
      const endedAt = cols[idxEndDate] ? new Date(cols[idxEndDate]).toISOString() : new Date().toISOString()
      
      const buyInVal = parseFloat(cols[idxBuyin]) || 0
      const cashOutVal = parseFloat(cols[idxCashedOut]) || 0
      const expenseVal = parseFloat(cols[idxExpenses]) || 0
      const notesVal = cols[idxNotes] || ''

      const rawExpenses: SessionExpense[] = expenseVal > 0 ? [{ id: crypto.randomUUID(), type: 'other', amount: expenseVal }] : []

      if (isTournament) {
        const newTournSession: LocalTournamentSession = {
          id: crypto.randomUUID(),
          userId,
          type: 'tournament',
          venueId: resolvedVenueId,
          gameConfigId: resolvedConfigId,
          startedAt,
          endedAt,
          entries: [{ type: 'initial', amount: buyInVal, occurredAt: startedAt }],
          payout: { amount: cashOutVal },
          expenses: rawExpenses,
          notes: notesVal || undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          _syncStatus: 'pending'
        }

        await db.tournamentSessions.put(newTournSession)

        // Upload tournament session to Supabase
        supabase.from('sessions').upsert({
          id: newTournSession.id,
          user_id: userId,
          session_type: 'tournament',
          venue_id: resolvedVenueId,
          game_config_id: resolvedConfigId,
          started_at: startedAt,
          ended_at: endedAt,
          notes: notesVal || null
        }).then(async () => {
          // Sync Entry
          await supabase.from('tournament_entries').upsert({
            id: crypto.randomUUID(),
            session_id: newTournSession.id,
            type: 'initial',
            amount: buyInVal,
            occurred_at: startedAt
          })

          // Sync Payout (tournament_session_details)
          await supabase.from('tournament_session_details').upsert({
            session_id: newTournSession.id,
            payout_amount: cashOutVal,
            payout_place: null
          })

          // Sync Expenses
          if (expenseVal > 0) {
            await supabase.from('session_expenses').upsert({
              id: rawExpenses[0].id,
              session_id: newTournSession.id,
              expense_type: 'other',
              amount: expenseVal,
              occurred_at: startedAt
            })
          }

          await db.tournamentSessions.update(newTournSession.id, { _syncStatus: 'synced' })
        })

      } else {
        const newSession: LocalCashSession = {
          id: crypto.randomUUID(),
          userId,
          type: 'cash',
          venueId: resolvedVenueId,
          gameConfigId: resolvedConfigId,
          startedAt,
          endedAt,
          buyIns: [{ amount: buyInVal, occurredAt: startedAt }],
          expenses: rawExpenses,
          cashOut: cashOutVal,
          notes: notesVal || undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          _syncStatus: 'pending'
        }

        await db.cashSessions.put(newSession)
        
        // Upload full session to Supabase
        supabase.from('sessions').upsert({
          id: newSession.id,
          user_id: userId,
          session_type: 'cash',
          venue_id: resolvedVenueId,
          game_config_id: resolvedConfigId,
          started_at: startedAt,
          ended_at: endedAt,
          notes: notesVal || null
        }).then(async () => {
          // Upsert Buy-In records (table is buy_ins)
          await supabase.from('buy_ins').upsert({
            id: crypto.randomUUID(),
            session_id: newSession.id,
            amount: buyInVal,
            occurred_at: startedAt
          })

          // Upsert Expenses if present
          if (expenseVal > 0) {
            await supabase.from('session_expenses').upsert({
              id: rawExpenses[0].id,
              session_id: newSession.id,
              expense_type: 'other',
              amount: expenseVal,
              occurred_at: startedAt
            })
          }

          // Upsert Cash-Out record (table is cash_session_details)
          await supabase.from('cash_session_details').upsert({
            session_id: newSession.id,
            cash_out: cashOutVal
          })

          // Mark as synced locally
          await db.cashSessions.update(newSession.id, { _syncStatus: 'synced' })
        })
      }

      importedCount++
    } catch (err: any) {
      errors.push(`Row ${i}: ${err.message || 'Unknown error'}`)
    }
  }

  return { imported: importedCount, errors }
}

export async function exportSessionsCSV(): Promise<string> {
  const sessions = await db.cashSessions.toArray()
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
    
    const buyInTotal = s.buyIns.reduce((sum: number, b) => sum + b.amount, 0)
    const cashedOut = s.cashOut ?? 0
    const profit = cashedOut - buyInTotal
    const expenseTotal = s.expenses.reduce((sum: number, e) => sum + e.amount, 0)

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
